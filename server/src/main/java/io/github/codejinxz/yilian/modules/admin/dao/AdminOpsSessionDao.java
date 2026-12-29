package io.github.codejinxz.yilian.modules.admin.dao;

import java.util.List;

/**
 * 运维页会话查询 Dao：{@code spring_session} 是 Spring Session JDBC 的托管表，无业务实体映射，走 MyBatis 查询；
 * 吊销=删除会话行与属性行（V10 后无物理外键，属性行需显式清理）。
 */
public interface AdminOpsSessionDao {

    /**
     * 分页查询未过期会话，按最后访问时间倒序。
     *
     * @param expiryAfterMillis 当前时刻的 epoch 毫秒（只列 EXPIRY_TIME 晚于它的行）
     * @param limit 本页大小
     * @param offset 偏移行数
     * @return 会话行列表
     */
    List<AdminOpsSessionRow> page(long expiryAfterMillis, int limit, int offset);

    /**
     * 统计未过期会话总数（分页 total）。
     *
     * @param expiryAfterMillis 当前时刻的 epoch 毫秒
     * @return 总行数
     */
    long count(long expiryAfterMillis);

    /**
     * 读取会话主体名；吊销前定位与审计排查用。
     *
     * @param primaryId 会话行主键
     * @return principal_name，会话不存在为 null
     */
    String principalName(String primaryId);

    /**
     * 吊销会话：在同一事务内先删除 {@code spring_session_ATTRIBUTES} 对应行，再删除 {@code spring_session} 行。
     *
     * <p>V10 已移除两表间的物理外键与级联删除，属性行必须由本方法显式清理；调用方须处于写事务中以保证两步原子。
     *
     * @param primaryId 会话行主键
     * @return 会话行删除行数；0 表示会话不存在或已被并发吊销
     */
    int deleteByPrimaryId(String primaryId);
}
