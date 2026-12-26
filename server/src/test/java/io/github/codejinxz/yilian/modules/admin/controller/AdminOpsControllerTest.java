package io.github.codejinxz.yilian.modules.admin.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.BusinessException;
import io.github.codejinxz.yilian.common.api.PageResponse;
import io.github.codejinxz.yilian.common.logging.ErrorLogRecorder;
import io.github.codejinxz.yilian.common.security.PasswordChangeRequiredInterceptor;
import io.github.codejinxz.yilian.common.security.RestAccessDeniedHandler;
import io.github.codejinxz.yilian.common.security.RestAuthenticationEntryPoint;
import io.github.codejinxz.yilian.common.security.SecurityConfig;
import io.github.codejinxz.yilian.common.security.YilianUserPrincipal;
import io.github.codejinxz.yilian.modules.admin.service.AdminOpsService;
import io.github.codejinxz.yilian.modules.admin.service.vo.AdminOpsSessionView;
import io.github.codejinxz.yilian.modules.admin.service.vo.OpsRateLimitView;
import io.github.codejinxz.yilian.modules.admin.service.vo.OpsRateLimitsView;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

/**
 * 运维页三端点（API §8.21–§8.23）的 HTTP 层切片测试：鉴权矩阵（匿名 401/非管理员 403）、 统一信封与分页形状、吊销的绑定与 40400 透传、限流投影正常与降级形状；
 * 吊销闭环与审计落行由 {@code AdminOpsSessionRevokeIntegrationTest}（真实 MySQL）覆盖。
 */
@WebMvcTest(controllers = AdminOpsController.class)
@Import({
    SecurityConfig.class,
    RestAuthenticationEntryPoint.class,
    RestAccessDeniedHandler.class,
    PasswordChangeRequiredInterceptor.class
})
class AdminOpsControllerTest {

    private static final YilianUserPrincipal ADMIN =
            YilianUserPrincipal.of(1L, "admin", "ADMIN", true);

    private static final YilianUserPrincipal USER =
            YilianUserPrincipal.of(7L, "learner", "USER", true);

    @Autowired private MockMvc mockMvc;

    @MockitoBean private AdminOpsService adminOpsService;

    @MockitoBean private JwtDecoder jwtDecoder;

    @MockitoBean private ErrorLogRecorder errorLogRecorder;

    /** [AC-2] 匿名访问运维端点：401 信封（code=40100），不触达 Service。 */
    @Test
    void opsEndpointsRejectAnonymousWith401() throws Exception {
        mockMvc.perform(get("/api/admin/ops/sessions"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(ApiCode.AUTH_REQUIRED.code()));
        mockMvc.perform(get("/api/admin/ops/rate-limits"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(ApiCode.AUTH_REQUIRED.code()));
        mockMvc.perform(delete("/api/admin/ops/sessions/{sessionId}", "primary-1").with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(ApiCode.AUTH_REQUIRED.code()));
        verifyNoInteractions(adminOpsService);
    }

    /** [AC-1] 非 ADMIN 登录用户访问运维端点：403 信封（code=40300），不触达 Service。 */
    @Test
    void opsEndpointsRejectNonAdminWith403() throws Exception {
        mockMvc.perform(
                        get("/api/admin/ops/sessions")
                                .with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        USER, null, "ROLE_USER"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(ApiCode.ACCESS_DENIED.code()));
        mockMvc.perform(
                        get("/api/admin/ops/rate-limits")
                                .with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        USER, null, "ROLE_USER"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(ApiCode.ACCESS_DENIED.code()));
        mockMvc.perform(
                        delete("/api/admin/ops/sessions/{sessionId}", "primary-1")
                                .with(csrf())
                                .with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        USER, null, "ROLE_USER"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(ApiCode.ACCESS_DENIED.code()));
        verifyNoInteractions(adminOpsService);
    }

    /** [AC-1] 管理员分页拉会话：信封 code=0、PageResponse 形状与逐字段形状。 */
    @Test
    void adminListsSessionsWithPagedEnvelope() throws Exception {
        when(adminOpsService.listSessions(2, 5))
                .thenReturn(
                        PageResponse.of(
                                List.of(
                                        new AdminOpsSessionView(
                                                "primary-1",
                                                "9f8e7d6c…",
                                                "learner",
                                                null,
                                                "2026-11-20T12:00:00Z",
                                                "2026-11-21T03:20:00Z")),
                                2,
                                5,
                                12));
        mockMvc.perform(
                        get("/api/admin/ops/sessions")
                                .param("page", "2")
                                .param("size", "5")
                                .with(csrf())
                                .with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(ApiCode.SUCCESS.code()))
                .andExpect(jsonPath("$.message").value("success"))
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].sessionId").value("primary-1"))
                .andExpect(jsonPath("$.data.items[0].sessionDigest").value("9f8e7d6c…"))
                .andExpect(jsonPath("$.data.items[0].username").value("learner"))
                .andExpect(jsonPath("$.data.items[0].ip").value(nullValue()))
                .andExpect(jsonPath("$.data.items[0].createdAt").value("2026-11-20T12:00:00Z"))
                .andExpect(jsonPath("$.data.items[0].lastAccessedAt").value("2026-11-21T03:20:00Z"))
                .andExpect(jsonPath("$.data.page").value(2))
                .andExpect(jsonPath("$.data.size").value(5))
                .andExpect(jsonPath("$.data.total").value(12))
                .andExpect(jsonPath("$.data.totalPages").value(3))
                .andExpect(jsonPath("$.data.hasNext").value(true));
    }

    /** [AC-1] 分页参数越界：Service 抛 40004 → 400 信封透传。 */
    @Test
    void sessionsRejectInvalidPaginationWith40004() throws Exception {
        when(adminOpsService.listSessions(0, 20))
                .thenThrow(new BusinessException(ApiCode.INVALID_PAGINATION));
        mockMvc.perform(
                        get("/api/admin/ops/sessions")
                                .param("page", "0")
                                .with(csrf())
                                .with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(ApiCode.INVALID_PAGINATION.code()));
    }

    /** [AC-3] 管理员拉限流投影：信封 code=0、items 归类/计数/窗口形状与 degraded=false。 */
    @Test
    void adminReadsRateLimitProjection() throws Exception {
        when(adminOpsService.rateLimits())
                .thenReturn(
                        OpsRateLimitsView.ok(
                                List.of(
                                        new OpsRateLimitView(
                                                "ip", "login", "203.0.113.7", 5, 59L))));
        mockMvc.perform(
                        get("/api/admin/ops/rate-limits")
                                .with(csrf())
                                .with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(ApiCode.SUCCESS.code()))
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].dimension").value("ip"))
                .andExpect(jsonPath("$.data.items[0].scene").value("login"))
                .andExpect(jsonPath("$.data.items[0].target").value("203.0.113.7"))
                .andExpect(jsonPath("$.data.items[0].count").value(5))
                .andExpect(jsonPath("$.data.items[0].windowSeconds").value(59))
                .andExpect(jsonPath("$.data.degraded").value(false))
                .andExpect(jsonPath("$.data.hint").value(nullValue()));
    }

    /** [AC-3] Redis 不可用降级：HTTP 200 + 空列表 + degraded=true + hint 提示。 */
    @Test
    void rateLimitsDegradeToEmptyListWithHint() throws Exception {
        when(adminOpsService.rateLimits()).thenReturn(OpsRateLimitsView.degradedProjection());
        mockMvc.perform(
                        get("/api/admin/ops/rate-limits")
                                .with(csrf())
                                .with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(ApiCode.SUCCESS.code()))
                .andExpect(jsonPath("$.data.items.length()").value(0))
                .andExpect(jsonPath("$.data.degraded").value(true))
                .andExpect(jsonPath("$.data.hint").value("Redis 不可用，限流计数暂不可见；主链路未受影响。"));
    }

    /** [AC-2] 管理员吊销会话：sessionId 与 reason 透传 Service，回执 revoked=true。 */
    @Test
    void adminRevokesSessionWithReason() throws Exception {
        mockMvc.perform(
                        delete("/api/admin/ops/sessions/{sessionId}", "primary-1")
                                .with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"reason\":\"设备丢失\"}")
                                .with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(ApiCode.SUCCESS.code()))
                .andExpect(jsonPath("$.data.revoked").value(true));

        ArgumentCaptor<String> sessionId = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> reason = ArgumentCaptor.forClass(String.class);
        verify(adminOpsService)
                .revokeSession(
                        eq(1L), eq("admin"), eq("ADMIN"), sessionId.capture(), reason.capture());
        assertThat(sessionId.getValue()).isEqualTo("primary-1");
        assertThat(reason.getValue()).isEqualTo("设备丢失");
    }

    /** [AC-2] 吊销不带请求体：reason 以 null 透传；会话不存在 40400 → 404 信封透传。 */
    @Test
    void revokeWithoutBodyPassesNullReasonAndMissingSessionMapsTo40400() throws Exception {
        doThrow(new BusinessException(ApiCode.NOT_FOUND, "会话不存在"))
                .when(adminOpsService)
                .revokeSession(eq(1L), eq("admin"), eq("ADMIN"), eq("gone"), isNull());
        mockMvc.perform(
                        delete("/api/admin/ops/sessions/{sessionId}", "gone")
                                .with(csrf())
                                .with(
                                        authentication(
                                                new TestingAuthenticationToken(
                                                        ADMIN, null, "ROLE_ADMIN"))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(ApiCode.NOT_FOUND.code()));
        verify(adminOpsService)
                .revokeSession(eq(1L), eq("admin"), eq("ADMIN"), eq("gone"), isNull());
    }
}
