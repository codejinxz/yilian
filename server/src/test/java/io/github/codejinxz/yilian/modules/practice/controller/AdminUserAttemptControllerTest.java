package io.github.codejinxz.yilian.modules.practice.controller;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import io.github.codejinxz.yilian.modules.practice.service.AdminUserAttemptService;
import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView;
import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView.Item;
import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView.Metrics;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 用户练习记录汇总端点（API §8.19）的 HTTP 层切片测试：管理员 200 信封与逐字段形状、 鉴权矩阵（匿名 401 / 非管理员 403）、用户不存在 40400、空数据形状；
 * 指标/热区聚合口径断言在 Service 层测试覆盖。
 */
@WebMvcTest(controllers = AdminUserAttemptController.class)
@Import({
    SecurityConfig.class,
    RestAuthenticationEntryPoint.class,
    RestAccessDeniedHandler.class,
    PasswordChangeRequiredInterceptor.class
})
class AdminUserAttemptControllerTest {

    private static final YilianUserPrincipal ADMIN =
            YilianUserPrincipal.of(1L, "admin", "ADMIN", true);

    private static final YilianUserPrincipal USER =
            YilianUserPrincipal.of(7L, "learner", "USER", true);

    private static final String URL = "/api/admin/users/7/attempts";

    @Autowired private MockMvc mockMvc;

    @MockitoBean private AdminUserAttemptService adminUserAttemptService;

    @MockitoBean private JwtDecoder jwtDecoder;

    @MockitoBean private ErrorLogRecorder errorLogRecorder;

    /** 匿名访问：401 信封（code=40100），不触达 Service。 */
    @Test
    void summaryRejectsAnonymousWith401() throws Exception {
        mockMvc.perform(get(URL))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(ApiCode.AUTH_REQUIRED.code()));
        verifyNoInteractions(adminUserAttemptService);
    }

    /** 非 ADMIN 登录用户：403 信封（code=40300），不触达 Service。 */
    @Test
    void summaryRejectsNonAdminWith403() throws Exception {
        mockMvc.perform(
                        get(URL).with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        USER, null, "ROLE_USER"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(ApiCode.ACCESS_DENIED.code()));
        verifyNoInteractions(adminUserAttemptService);
    }

    /** 管理员访问成功：ApiResponse 信封携带 §8.19 全部字段（metrics/heat/items 逐字段）。 */
    @Test
    void summaryReturnsEnvelopeWithAllContractFields() throws Exception {
        when(adminUserAttemptService.summary(7L)).thenReturn(view());
        mockMvc.perform(
                        get(URL).with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(ApiCode.SUCCESS.code()))
                .andExpect(jsonPath("$.data.metrics.totalAttempts").value(12))
                .andExpect(jsonPath("$.data.metrics.avgScore").value(82))
                .andExpect(jsonPath("$.data.metrics.activeDays30").value(5))
                .andExpect(jsonPath("$.data.metrics.streakDays").value(3))
                .andExpect(jsonPath("$.data.heat.length()").value(30))
                .andExpect(jsonPath("$.data.heat[0]").value(0))
                .andExpect(jsonPath("$.data.heat[29]").value(2))
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(
                        jsonPath("$.data.items[0].attemptId")
                                .value("3f0e5c1a-0000-0000-0000-000000000001"))
                .andExpect(
                        jsonPath("$.data.items[0].sentenceId")
                                .value("01JAAAAAAAAAAAAAAAAAAAAAAAAA"))
                .andExpect(jsonPath("$.data.items[0].zh").value("他昨晚没有出现在会议上。"))
                .andExpect(
                        jsonPath("$.data.items[0].ref")
                                .value("He was absent from the meeting last night."))
                .andExpect(jsonPath("$.data.items[0].mode").value("FREE"))
                .andExpect(jsonPath("$.data.items[0].kind").value("FIRST"))
                .andExpect(jsonPath("$.data.items[0].score").value(85))
                .andExpect(jsonPath("$.data.items[0].createdAt").value("2026-11-20T02:00:00Z"));
    }

    /** 目标用户不存在：Service 抛 40400 → 404 信封。 */
    @Test
    void summaryRejectsMissingUserWith40400() throws Exception {
        when(adminUserAttemptService.summary(7L))
                .thenThrow(new BusinessException(ApiCode.NOT_FOUND, "用户不存在"));
        mockMvc.perform(
                        get(URL).with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(ApiCode.NOT_FOUND.code()));
    }

    /** 空数据：四项指标归零、avgScore 为 null、heat 仍固定 30 桶全 0、items 空数组。 */
    @Test
    void summaryReturnsEmptyShapeForUserWithoutAttempts() throws Exception {
        when(adminUserAttemptService.summary(7L))
                .thenReturn(
                        new AdminUserAttemptSummaryView(
                                new Metrics(0, null, 0, 0), Collections.nCopies(30, 0), List.of()));
        mockMvc.perform(
                        get(URL).with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(ApiCode.SUCCESS.code()))
                .andExpect(jsonPath("$.data.metrics.totalAttempts").value(0))
                .andExpect(jsonPath("$.data.metrics.avgScore").doesNotExist())
                .andExpect(jsonPath("$.data.metrics.activeDays30").value(0))
                .andExpect(jsonPath("$.data.metrics.streakDays").value(0))
                .andExpect(jsonPath("$.data.heat.length()").value(30))
                .andExpect(jsonPath("$.data.items.length()").value(0));
    }

    /** 构造 §8.19 契约示例形状：heat 30 桶（末位 2）+ 单条作答行。 */
    private static AdminUserAttemptSummaryView view() {
        return new AdminUserAttemptSummaryView(
                new Metrics(12, 82, 5, 3),
                heat(),
                List.of(
                        new Item(
                                "3f0e5c1a-0000-0000-0000-000000000001",
                                "01JAAAAAAAAAAAAAAAAAAAAAAAAA",
                                "他昨晚没有出现在会议上。",
                                "He was absent from the meeting last night.",
                                "FREE",
                                "FIRST",
                                85,
                                Instant.parse("2026-11-20T02:00:00Z"))));
    }

    /** 构造 30 桶热区，末位（用户本地今天）填 2。 */
    private static List<Integer> heat() {
        List<Integer> heat = new ArrayList<>(Collections.nCopies(30, 0));
        heat.set(29, 2);
        return heat;
    }
}
