package io.github.codejinxz.yilian.modules.admin.service.impl;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.BusinessException;
import io.github.codejinxz.yilian.modules.admin.service.AdminAuditEventService;
import io.github.codejinxz.yilian.modules.admin.service.AdminUserExportService;
import io.github.codejinxz.yilian.modules.auth.vo.AccountExportView;
import io.github.codejinxz.yilian.modules.practice.service.PracticeService;
import io.github.codejinxz.yilian.modules.practice.service.vo.UserDataExportView;
import io.github.codejinxz.yilian.modules.system.service.UserAccountService;
import io.github.codejinxz.yilian.modules.system.service.dto.UserCredentials;
import io.github.codejinxz.yilian.modules.system.service.dto.UserSettings;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * 管理端单用户数据导出实现（API §8.20）：目标存在性 → 审计先行落库 → 账号块与练习域切片装配。
 *
 * <p>审计与装配在同一事务：装配中途失败随事务回滚，不留「有导出痕迹却没导出」的反向痕迹。 已删目标不拦——30 天冷静期数据原样保留供管理员争议期处置，与用户练习记录的只读口径一致；
 * 账号块只取身份投影与设置，凭据投影（密码哈希/TOTP 材料/恢复码）不进导出视图。
 */
@Service
public class AdminUserExportServiceImpl implements AdminUserExportService {

    private final UserAccountService userAccountService;

    private final PracticeService practiceService;

    private final AdminAuditEventService adminAuditEventService;

    /**
     * @param userAccountService 账号用例服务（system 模块接口）
     * @param practiceService 练习域导出切片装配（practice 模块接口）
     * @param adminAuditEventService 审计写入服务（admin 域）
     */
    public AdminUserExportServiceImpl(
            UserAccountService userAccountService,
            PracticeService practiceService,
            AdminAuditEventService adminAuditEventService) {
        this.userAccountService = userAccountService;
        this.practiceService = practiceService;
        this.adminAuditEventService = adminAuditEventService;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public AccountExportView exportUserData(
            Long actorId, String actorName, String actorRole, long userId, String reason) {
        UserCredentials user =
                userAccountService
                        .findById(userId)
                        .orElseThrow(() -> new BusinessException(ApiCode.NOT_FOUND, "用户不存在"));
        adminAuditEventService.recordExportUserData(actorId, actorName, actorRole, userId, reason);
        UserSettings settings = userAccountService.getSettings(userId);
        UserDataExportView slice = practiceService.exportUserData(userId);
        return new AccountExportView(
                1,
                Instant.now().toString(),
                new AccountExportView.AccountBlock(
                        user.id(),
                        user.username(),
                        user.email(),
                        user.createdAt().toString(),
                        new AccountExportView.SettingsBlock(
                                settings.timezone(),
                                settings.dailyGoal(),
                                settings.ratingStandard(),
                                settings.desiredRetention(),
                                settings.theme(),
                                settings.notificationsEnabled())),
                slice.attempts(),
                slice.attemptGradings(),
                slice.appeals(),
                slice.reviewCards());
    }
}
