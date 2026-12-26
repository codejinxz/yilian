package io.github.codejinxz.yilian.modules.admin.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.BusinessException;
import io.github.codejinxz.yilian.modules.admin.service.AdminAuditEventService;
import io.github.codejinxz.yilian.modules.auth.vo.AccountExportView;
import io.github.codejinxz.yilian.modules.practice.service.PracticeService;
import io.github.codejinxz.yilian.modules.practice.service.vo.UserDataExportView;
import io.github.codejinxz.yilian.modules.system.entity.UserRole;
import io.github.codejinxz.yilian.modules.system.service.UserAccountService;
import io.github.codejinxz.yilian.modules.system.service.dto.UserCredentials;
import io.github.codejinxz.yilian.modules.system.service.dto.UserSettings;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import tools.jackson.databind.node.JsonNodeFactory;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/** 管理端单用户数据导出服务单测（API §8.20）：目标存在性（40400 且不落审计）、 审计先行落库（固定动作/对象/targetId、原因透传）、账号块与四切片装配、已删目标不拦。 */
class AdminUserExportServiceImplTest {

    private UserAccountService userAccountService;

    private PracticeService practiceService;

    private AdminAuditEventService adminAuditEventService;

    private AdminUserExportServiceImpl service;

    @BeforeEach
    void setUp() {
        userAccountService = mock(UserAccountService.class);
        practiceService = mock(PracticeService.class);
        adminAuditEventService = mock(AdminAuditEventService.class);
        service =
                new AdminUserExportServiceImpl(
                        userAccountService, practiceService, adminAuditEventService);
    }

    /** 目标用户不存在：40400；没有发生导出，不落审计也不装配切片。 */
    @Test
    void exportRejectsMissingUserWith40400() {
        when(userAccountService.findById(7L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.exportUserData(1L, "admin", "ADMIN", 7L, "用户申请"))
                .isInstanceOfSatisfying(
                        BusinessException.class,
                        exception -> assertThat(exception.apiCode()).isEqualTo(ApiCode.NOT_FOUND));

        verify(userAccountService).findById(7L);
        verifyNoInteractions(adminAuditEventService, practiceService);
    }

    /** 成功导出：审计先行落库（固定动作/targetType/targetId、原因透传），账号块与四切片按源装配。 */
    @Test
    void exportAuditsThenAssemblesAccountBlockAndSlices() {
        when(userAccountService.findById(7L)).thenReturn(Optional.of(credentials(false)));
        when(adminAuditEventService.recordExportUserData(1L, "admin", "ADMIN", 7L, "用户申请"))
                .thenReturn(501L);
        when(userAccountService.getSettings(7L)).thenReturn(settings());
        UserDataExportView slice = slice();
        when(practiceService.exportUserData(7L)).thenReturn(slice);

        AccountExportView view = service.exportUserData(1L, "admin", "ADMIN", 7L, " 用户申请 ");

        verify(adminAuditEventService).recordExportUserData(1L, "admin", "ADMIN", 7L, " 用户申请 ");
        assertThat(view.schemaVersion()).isEqualTo(1);
        assertThat(view.exportedAtUtc()).isNotBlank();
        assertThat(view.account().id()).isEqualTo(7L);
        assertThat(view.account().username()).isEqualTo("learner");
        assertThat(view.account().email()).isEqualTo("learner@example.com");
        assertThat(view.account().createdAtUtc()).isEqualTo("2026-11-01T00:00:00Z");
        assertThat(view.account().settings().timezone()).isEqualTo("Asia/Shanghai");
        assertThat(view.account().settings().dailyGoal()).isEqualTo(3);
        assertThat(view.account().settings().desiredRetention()).isEqualByComparingTo("0.900");
        // 切片原样透传练习域装配结果，不在 admin 侧二次加工。
        assertThat(view.attempts()).isSameAs(slice.attempts());
        assertThat(view.attemptGradings()).isSameAs(slice.attemptGradings());
        assertThat(view.appeals()).isSameAs(slice.appeals());
        assertThat(view.reviewCards()).isSameAs(slice.reviewCards());
    }

    /** 已删目标不拦：冷静期数据原样保留供争议期处置，审计照常留痕。 */
    @Test
    void exportAllowsDeletedTargetWithAudit() {
        when(userAccountService.findById(7L)).thenReturn(Optional.of(credentials(true)));
        when(userAccountService.getSettings(7L)).thenReturn(settings());
        when(practiceService.exportUserData(7L))
                .thenReturn(new UserDataExportView(List.of(), List.of(), List.of(), List.of()));

        AccountExportView view = service.exportUserData(1L, "admin", "ADMIN", 7L, null);

        verify(adminAuditEventService).recordExportUserData(1L, "admin", "ADMIN", 7L, null);
        assertThat(view.account().username()).isEqualTo("learner");
        assertThat(view.attempts()).isEmpty();
    }

    /** 构造目标用户凭据投影。 */
    private static UserCredentials credentials(boolean deleted) {
        return new UserCredentials(
                7L,
                "learner@example.com",
                "learner",
                "$2a$10$placeholder",
                UserRole.USER,
                true,
                true,
                false,
                "Asia/Shanghai",
                3,
                new BigDecimal("0.900"),
                deleted,
                Instant.parse("2026-11-01T00:00:00Z"));
    }

    /** 构造目标用户设置。 */
    private static UserSettings settings() {
        return new UserSettings(
                "Asia/Shanghai", 3, "TEM8", new BigDecimal("0.900"), "paper", false);
    }

    /** 构造每切片一行的练习域切片。 */
    private static UserDataExportView slice() {
        return new UserDataExportView(
                List.of(attemptLine()), List.of(gradingLine()), List.of(appealLine()), List.of());
    }

    /** 构造一条答题提交行。 */
    private static UserDataExportView.AttemptLine attemptLine() {
        return new UserDataExportView.AttemptLine(
                "a-1",
                7L,
                null,
                "01JAAAAAAAAAAAAAAAAAAAAAAAAA",
                1L,
                1,
                "FREE",
                "FIRST",
                null,
                JsonNodeFactory.instance.textNode("He was absent from the meeting last night."),
                "answer-hash-placeholder",
                0,
                4200,
                null,
                Instant.parse("2026-11-20T02:00:00Z"));
    }

    /** 构造一条首判判分行。 */
    private static UserDataExportView.GradingLine gradingLine() {
        return new UserDataExportView.GradingLine(
                11L,
                "a-1",
                1,
                85,
                100,
                "{\"score\":85}",
                "LOCAL",
                "norm-1",
                "TEM8",
                null,
                null,
                null,
                Instant.parse("2026-11-20T02:00:01Z"));
    }

    /** 构造一条待裁决申诉行。 */
    private static UserDataExportView.AppealLine appealLine() {
        return new UserDataExportView.AppealLine(
                21L,
                "a-1",
                "grammar-tense",
                "01JAAAAAAAAAAAAAAAAAAAAAAAAA",
                0,
                7L,
                "DISPUTE",
                "PENDING",
                "He was not absent",
                "我认为时态没问题",
                null,
                null,
                null,
                null,
                null,
                null,
                Instant.parse("2026-11-20T03:00:00Z"));
    }
}
