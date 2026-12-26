package io.github.codejinxz.yilian.modules.system.service.dto;

import io.github.codejinxz.yilian.modules.system.entity.AppUser;
import io.github.codejinxz.yilian.modules.system.entity.UserRole;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * 认证与练习所需的账号只读视图。
 *
 * <p>其他模块只依赖该 DTO，不直接引用 system 的持久化实体；密码哈希仅在认证服务内部用于比对，不得到达控制器。
 *
 * @param id 用户 id
 * @param email 邮箱，可为 null
 * @param username 登录名
 * @param passwordHash BCrypt 哈希
 * @param role 角色
 * @param enabled 账号是否启用
 * @param passwordChanged 是否已改初始密码
 * @param totpEnabled 是否已启用两步验证（true 时登录密码步返回 40305 challenge）
 * @param timezone IANA 时区，FSRS 日界与 today 使用
 * @param dailyGoal 每日目标
 * @param desiredRetention FSRS 期望保留率
 * @param deleted 是否已软删
 * @param createdAt 注册时间（UTC；账号导出账号块用）
 */
public record UserCredentials(
        long id,
        String email,
        String username,
        String passwordHash,
        UserRole role,
        boolean enabled,
        boolean passwordChanged,
        boolean totpEnabled,
        String timezone,
        int dailyGoal,
        BigDecimal desiredRetention,
        boolean deleted,
        Instant createdAt) {

    /**
     * 从实体抽取认证所需字段，避免把 JPA 实体带出 system 模块。
     *
     * @param user 账号实体
     * @return 只读认证视图
     */
    public static UserCredentials from(AppUser user) {
        return new UserCredentials(
                user.getId(),
                user.getEmail(),
                user.getUsername(),
                user.getPasswordHash(),
                user.getRole(),
                user.isEnabled(),
                user.isPasswordChanged(),
                user.isTotpEnabled(),
                user.getTimezone(),
                user.getDailyGoal(),
                user.getDesiredRetention(),
                user.getDeletedAt() != null,
                user.getCreatedAt());
    }
}
