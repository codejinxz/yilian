package io.github.codejinxz.yilian.modules.admin.controller;

import io.github.codejinxz.yilian.common.api.ApiResponse;
import io.github.codejinxz.yilian.common.api.PageResponse;
import io.github.codejinxz.yilian.common.security.YilianUserPrincipal;
import io.github.codejinxz.yilian.modules.admin.service.AdminOpsService;
import io.github.codejinxz.yilian.modules.admin.service.dto.OpsRevokeSessionRequest;
import io.github.codejinxz.yilian.modules.admin.service.vo.AdminOpsSessionView;
import io.github.codejinxz.yilian.modules.admin.service.vo.OpsRateLimitsView;
import io.github.codejinxz.yilian.modules.admin.service.vo.SessionRevokeView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 运维页端点（/api/admin/ops，API §8.21–§8.23）：refresh 会话分页视图、手动吊销与限流投影。
 *
 * <p>吊销端点刻意不标 {@code @OperationLog}：审计行（action=OPS_REVOKE_SESSION）在服务事务内
 * 先行落库，吊销失败随事务回滚；再挂切面会落一条重复的吊销痕迹（§8.7/§8.20 同口径）。
 */
@RestController
@RequestMapping("/api/admin/ops")
@Tag(name = "admin/ops", description = "运维页：会话吊销与限流观测")
public class AdminOpsController {

    private final AdminOpsService adminOpsService;

    /**
     * @param adminOpsService 运维页用例服务
     */
    public AdminOpsController(AdminOpsService adminOpsService) {
        this.adminOpsService = adminOpsService;
    }

    /**
     * 会话分页视图：未过期 refresh 会话按最后访问倒序。
     *
     * @param page 页码，从 1 开始
     * @param size 每页大小，默认 20
     * @return 分页会话视图
     */
    @Operation(
            summary = "运维页会话列表",
            description = "spring_session JDBC 只读投影；sessionId 为行主键，Cookie 凭据 SESSION_ID 只出摘要。")
    @GetMapping("/sessions")
    public ApiResponse<PageResponse<AdminOpsSessionView>> sessions(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(adminOpsService.listSessions(page, size));
    }

    /**
     * 手动吊销单个 refresh 会话；审计先行落库，会话不存在回 40400。
     *
     * @param sessionId 会话行主键（§8.21 列表的 sessionId）
     * @param request 可选原因，随审计落库
     * @param actor 当前管理员
     * @return 吊销回执
     */
    @Operation(
            summary = "吊销会话",
            description = "删除 spring_session 行（Spring Session 原生吊销语义）；该会话下一次 refresh 即 401。")
    @DeleteMapping("/sessions/{sessionId}")
    public ApiResponse<SessionRevokeView> revokeSession(
            @PathVariable String sessionId,
            @RequestBody(required = false) OpsRevokeSessionRequest request,
            @AuthenticationPrincipal YilianUserPrincipal actor) {
        adminOpsService.revokeSession(
                actor.id(),
                actor.getUsername(),
                actor.role(),
                sessionId,
                request == null ? null : request.reason());
        return ApiResponse.success(new SessionRevokeView(true));
    }

    /**
     * Redis 限流计数投影；Redis 不可用降级为空列表加提示，HTTP 仍 200。
     *
     * @return 限流投影视图
     */
    @Operation(
            summary = "限流计数投影",
            description = "SCAN 遍历 ratelimit 键取 ZCARD/TTL；Redis 不可用时 degraded=true，主链路不阻塞。")
    @GetMapping("/rate-limits")
    public ApiResponse<OpsRateLimitsView> rateLimits() {
        return ApiResponse.success(adminOpsService.rateLimits());
    }
}
