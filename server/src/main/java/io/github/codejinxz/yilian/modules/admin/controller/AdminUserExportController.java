package io.github.codejinxz.yilian.modules.admin.controller;

import io.github.codejinxz.yilian.common.security.YilianUserPrincipal;
import io.github.codejinxz.yilian.modules.admin.service.AdminUserExportService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.time.ZoneOffset;

/**
 * 管理端单用户数据导出入口（/api/admin/users/{userId}/export，API §8.20）。
 *
 * <p>本端点刻意不标 {@code @OperationLog}：审计行（action=ADMIN_EXPORT_USER_DATA）在服务事务内
 * 先行落库，装配失败随事务回滚；再挂切面会落一条重复的导出痕迹。响应体为导出 JSON 本身 （文件下载语义），与本人导出同为统一信封的显式例外。
 */
@RestController
@RequestMapping("/api/admin/users")
@Tag(name = "admin/users/export", description = "管理端单用户数据导出（审计留痕）")
@SecurityRequirement(name = "bearerAuth")
public class AdminUserExportController {

    private final AdminUserExportService adminUserExportService;

    private final ObjectMapper objectMapper;

    /**
     * @param adminUserExportService 单用户导出用例服务
     * @param objectMapper JSON 序列化（导出文件体）
     */
    public AdminUserExportController(
            AdminUserExportService adminUserExportService, ObjectMapper objectMapper) {
        this.adminUserExportService = adminUserExportService;
        this.objectMapper = objectMapper;
    }

    /**
     * 导出目标用户的整包数据；可选原因随查询参数进审计，单用户路径无批量形态。
     *
     * @param userId 目标用户 id
     * @param reason 操作原因，可空
     * @param actor 当前管理员
     * @return 导出 JSON 附件（文件名含目标用户 id）
     */
    @Operation(
            summary = "导出用户数据",
            description =
                    "管理员导出目标用户整包数据（账号块 + attempts + attempt_gradings + appeals +"
                            + " review_cards）；响应体为导出 JSON 本身（非统一信封），"
                            + "带 Content-Disposition: attachment，文件名 yilian-export-user-<userId>-<UTC日期>.json。"
                            + "不含密码哈希与两步验证材料；单用户路径，无批量形态。")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "导出成功；响应体为导出 JSON 本身"),
        @ApiResponse(responseCode = "404", description = "目标用户不存在（code=40400）")
    })
    @GetMapping("/{userId}/export")
    public ResponseEntity<String> export(
            @PathVariable long userId,
            @RequestParam(required = false) String reason,
            @AuthenticationPrincipal YilianUserPrincipal actor) {
        String body =
                objectMapper.writeValueAsString(
                        adminUserExportService.exportUserData(
                                actor.id(), actor.getUsername(), actor.role(), userId, reason));
        String filename =
                "yilian-export-user-" + userId + "-" + LocalDate.now(ZoneOffset.UTC) + ".json";
        return ResponseEntity.ok()
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + filename + "\"")
                .contentType(MediaType.APPLICATION_JSON)
                .body(body);
    }
}
