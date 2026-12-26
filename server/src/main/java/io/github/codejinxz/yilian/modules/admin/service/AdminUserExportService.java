package io.github.codejinxz.yilian.modules.admin.service;

import io.github.codejinxz.yilian.modules.auth.vo.AccountExportView;

/**
 * 管理端单用户数据导出用例（API §8.20）：目标用户的账号块与练习域四切片整包一次装配。
 *
 * <p>与本人导出（§4.11）完全同构，复用同一导出视图；差异只在数据范围按管理员指定的目标用户 过滤，且动作落管理端审计。凭据投影（密码哈希/TOTP 材料/恢复码）不进导出文件。
 */
public interface AdminUserExportService {

    /**
     * 装配目标用户的整包导出视图；审计行先于装配落库，装配失败随事务回滚。
     *
     * @param actorId 操作管理员 id
     * @param actorName 操作管理员用户名
     * @param actorRole 操作管理员角色
     * @param userId 被导出的目标用户 id
     * @param reason 导出原因，可空
     * @return 导出视图（响应体为导出 JSON 本身，非统一信封）
     * @throws io.github.codejinxz.yilian.common.api.BusinessException 目标用户不存在（40400）
     */
    AccountExportView exportUserData(
            Long actorId, String actorName, String actorRole, long userId, String reason);
}
