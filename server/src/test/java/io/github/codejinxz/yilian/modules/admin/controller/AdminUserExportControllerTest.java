package io.github.codejinxz.yilian.modules.admin.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.BusinessException;
import io.github.codejinxz.yilian.common.logging.ErrorLogRecorder;
import io.github.codejinxz.yilian.common.security.PasswordChangeRequiredInterceptor;
import io.github.codejinxz.yilian.common.security.RestAccessDeniedHandler;
import io.github.codejinxz.yilian.common.security.RestAuthenticationEntryPoint;
import io.github.codejinxz.yilian.common.security.SecurityConfig;
import io.github.codejinxz.yilian.common.security.YilianUserPrincipal;
import io.github.codejinxz.yilian.modules.admin.service.AdminUserExportService;
import io.github.codejinxz.yilian.modules.auth.vo.AccountExportView;
import io.github.codejinxz.yilian.modules.practice.service.vo.UserDataExportView;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import tools.jackson.databind.node.JsonNodeFactory;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * 管理端单用户数据导出端点（API §8.20）的 HTTP 层切片测试：鉴权矩阵（匿名 401 / 非管理员 403）、 裸导出 JSON + Content-Disposition
 * 附件头（信封例外形态）、四切片完整、凭据投影不出现、 目标用户不存在 40400；审计落行与目标存在性断言在 Service 层测试覆盖。
 */
@WebMvcTest(controllers = AdminUserExportController.class)
@Import({
    SecurityConfig.class,
    RestAuthenticationEntryPoint.class,
    RestAccessDeniedHandler.class,
    PasswordChangeRequiredInterceptor.class
})
class AdminUserExportControllerTest {

    private static final YilianUserPrincipal ADMIN =
            YilianUserPrincipal.of(1L, "admin", "ADMIN", true);

    private static final YilianUserPrincipal USER =
            YilianUserPrincipal.of(7L, "learner", "USER", true);

    private static final String URL = "/api/admin/users/7/export";

    @Autowired private MockMvc mockMvc;

    @MockitoBean private AdminUserExportService adminUserExportService;

    @MockitoBean private JwtDecoder jwtDecoder;

    @MockitoBean private ErrorLogRecorder errorLogRecorder;

    /** 匿名访问：401 信封（code=40100），不触达 Service。 */
    @Test
    void exportRejectsAnonymousWith401() throws Exception {
        mockMvc.perform(get(URL))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(ApiCode.AUTH_REQUIRED.code()));
        verifyNoInteractions(adminUserExportService);
    }

    /** 非 ADMIN 登录用户：403 信封（code=40300），不触达 Service。 */
    @Test
    void exportRejectsNonAdminWith403() throws Exception {
        mockMvc.perform(
                        get(URL).with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        USER, null, "ROLE_USER"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(ApiCode.ACCESS_DENIED.code()));
        verifyNoInteractions(adminUserExportService);
    }

    /** 管理员导出成功：响应体为裸导出 JSON（非统一信封）+ 附件头含目标用户 id；reason 透传 Service。 */
    @Test
    void exportReturnsRawJsonWithAttachmentHeaderAndDelegatesReason() throws Exception {
        when(adminUserExportService.exportUserData(1L, "admin", "ADMIN", 7L, "数据争议备份"))
                .thenReturn(exportView());

        MvcResult result =
                mockMvc.perform(
                                get(URL).queryParam("reason", "数据争议备份")
                                        .with(
                                                authentication(
                                                        new TestingAuthenticationToken(
                                                                ADMIN, null, "ROLE_ADMIN"))))
                        .andExpect(status().isOk())
                        .andExpect(
                                header().string(
                                                "Content-Disposition",
                                                org.hamcrest.Matchers.containsString("attachment")))
                        .andExpect(
                                header().string(
                                                "Content-Disposition",
                                                org.hamcrest.Matchers.containsString(
                                                        "yilian-export-user-7-")))
                        .andReturn();

        // 裸导出 JSON：schemaVersion 在顶层而非信封 data 内；body 是可归档的纯数据。
        String body =
                result.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        org.assertj.core.api.Assertions.assertThat(body).contains("\"schemaVersion\":1");
        org.assertj.core.api.Assertions.assertThat(body).contains("\"username\":\"learner\"");
        org.assertj.core.api.Assertions.assertThat(body)
                .doesNotContain("\"code\":0,\"message\":\"success\"");
        verify(adminUserExportService).exportUserData(1L, "admin", "ADMIN", 7L, "数据争议备份");
    }

    /** 四切片完整：attempts/attemptGradings/appeals/reviewCards 逐切片有行且键正确。 */
    @Test
    void exportContainsAllFourSlices() throws Exception {
        when(adminUserExportService.exportUserData(
                        org.mockito.ArgumentMatchers.eq(1L),
                        org.mockito.ArgumentMatchers.eq("admin"),
                        org.mockito.ArgumentMatchers.eq("ADMIN"),
                        org.mockito.ArgumentMatchers.eq(7L),
                        org.mockito.ArgumentMatchers.isNull()))
                .thenReturn(exportView());

        mockMvc.perform(
                        get(URL).with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.schemaVersion").value(1))
                .andExpect(jsonPath("$.exportedAtUtc").value("2026-11-21T00:00:00Z"))
                .andExpect(jsonPath("$.account.id").value(7))
                .andExpect(jsonPath("$.account.username").value("learner"))
                .andExpect(jsonPath("$.account.email").value("learner@example.com"))
                .andExpect(jsonPath("$.account.createdAtUtc").value("2026-11-01T00:00:00Z"))
                .andExpect(jsonPath("$.account.settings.timezone").value("Asia/Shanghai"))
                .andExpect(jsonPath("$.attempts.length()").value(1))
                .andExpect(jsonPath("$.attempts[0].id").value("a-1"))
                .andExpect(jsonPath("$.attempts[0].userId").value(7))
                .andExpect(
                        jsonPath("$.attempts[0].sentenceId").value("01JAAAAAAAAAAAAAAAAAAAAAAAAA"))
                .andExpect(jsonPath("$.attemptGradings.length()").value(1))
                .andExpect(jsonPath("$.attemptGradings[0].attemptId").value("a-1"))
                .andExpect(jsonPath("$.attemptGradings[0].score").value(85))
                .andExpect(jsonPath("$.appeals.length()").value(1))
                .andExpect(jsonPath("$.appeals[0].attemptId").value("a-1"))
                .andExpect(jsonPath("$.appeals[0].kind").value("DISPUTE"))
                .andExpect(jsonPath("$.reviewCards.length()").value(1))
                .andExpect(
                        jsonPath("$.reviewCards[0].sentenceId")
                                .value("01JAAAAAAAAAAAAAAAAAAAAAAAAA"))
                .andExpect(jsonPath("$.reviewCards[0].stability").value(2.5));
    }

    /** 凭据投影不进文件：密码哈希、TOTP 材料、恢复码字段与序列化痕迹均不出现。 */
    @Test
    void exportNeverCarriesCredentialProjection() throws Exception {
        when(adminUserExportService.exportUserData(
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.eq(7L),
                        org.mockito.ArgumentMatchers.any()))
                .thenReturn(exportView());

        MvcResult result =
                mockMvc.perform(
                                get(URL).with(
                                                authentication(
                                                        new TestingAuthenticationToken(
                                                                ADMIN, null, "ROLE_ADMIN"))))
                        .andExpect(status().isOk())
                        .andReturn();

        String body =
                result.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        org.assertj.core.api.Assertions.assertThat(body)
                .doesNotContain(
                        "passwordHash",
                        "password",
                        "totpSecret",
                        "totp",
                        "recoveryCodes",
                        "secret");
    }

    /** 目标用户不存在：Service 抛 40400 → 404 信封（失败路径仍走统一信封）。 */
    @Test
    void exportRejectsMissingUserWith40400() throws Exception {
        when(adminUserExportService.exportUserData(
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.eq(7L),
                        org.mockito.ArgumentMatchers.any()))
                .thenThrow(new BusinessException(ApiCode.NOT_FOUND, "用户不存在"));

        mockMvc.perform(
                        get(URL).with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(ApiCode.NOT_FOUND.code()));
    }

    /** 构造 §8.20 契约形状：账号块 + 每切片一行的导出视图。 */
    private static AccountExportView exportView() {
        return new AccountExportView(
                1,
                "2026-11-21T00:00:00Z",
                new AccountExportView.AccountBlock(
                        7L,
                        "learner",
                        "learner@example.com",
                        "2026-11-01T00:00:00Z",
                        new AccountExportView.SettingsBlock(
                                "Asia/Shanghai",
                                3,
                                "TEM8",
                                new BigDecimal("0.900"),
                                "paper",
                                false)),
                List.of(attemptLine()),
                List.of(gradingLine()),
                List.of(appealLine()),
                List.of(reviewCardLine()));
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

    /** 构造一张复习卡行。 */
    private static UserDataExportView.ReviewCardLine reviewCardLine() {
        return new UserDataExportView.ReviewCardLine(
                31L,
                7L,
                "01JAAAAAAAAAAAAAAAAAAAAAAAAA",
                "FREE",
                "LEARNING",
                "REVIEW",
                Instant.parse("2026-11-22T00:00:00Z"),
                2.5,
                4.8,
                3,
                0,
                2,
                1,
                3,
                Instant.parse("2026-11-21T00:00:00Z"),
                "a-1",
                Instant.parse("2026-11-18T00:00:00Z"));
    }
}
