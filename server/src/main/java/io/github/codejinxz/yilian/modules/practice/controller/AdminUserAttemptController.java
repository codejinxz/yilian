package io.github.codejinxz.yilian.modules.practice.controller;

import io.github.codejinxz.yilian.common.api.ApiResponse;
import io.github.codejinxz.yilian.modules.practice.service.AdminUserAttemptService;
import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 管理端用户练习记录端点（/api/admin/users/{userId}/attempts，API §8.19）。
 *
 * <p>纯读端点不标 {@code @OperationLog}（读接口默认不落审计）；抽屉里的逐条原文查看 经查看原文端点单独必填原因并落审计。与用户管理的
 * AdminUserController 同基路径分属两个控制器：本类只挂练习域的 GET 子路径。
 */
@RestController
@RequestMapping("/api/admin/users")
@Tag(name = "admin/users", description = "管理端用户管理")
public class AdminUserAttemptController {

    private final AdminUserAttemptService adminUserAttemptService;

    /**
     * @param adminUserAttemptService 用户练习记录汇总服务
     */
    public AdminUserAttemptController(AdminUserAttemptService adminUserAttemptService) {
        this.adminUserAttemptService = adminUserAttemptService;
    }

    /**
     * 某用户的练习记录汇总：四项指标、近 30 天热区与最近作答。
     *
     * @param userId 目标用户 id
     * @return 汇总视图
     */
    @Operation(summary = "用户练习记录汇总", description = "指标/热区/最近作答；zh/ref 取作答时题目版本")
    @GetMapping("/{userId}/attempts")
    public ApiResponse<AdminUserAttemptSummaryView> summary(@PathVariable long userId) {
        return ApiResponse.success(adminUserAttemptService.summary(userId));
    }
}
