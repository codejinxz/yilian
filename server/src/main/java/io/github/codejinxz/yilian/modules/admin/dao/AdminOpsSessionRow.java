package io.github.codejinxz.yilian.modules.admin.dao;

/**
 * 运维会话查询行（{@code spring_session} 原生列；非业务实体，无 JPA 映射，走 JdbcTemplate 直查）。
 *
 * @param primaryId 会话行主键（PRIMARY_ID），吊销路径参数
 * @param sessionId Spring Session 对外会话 id（Cookie 凭据，仅用于派生摘要）
 * @param principalName 会话主体索引名（登录名）
 * @param username users.username join 归一结果，未映射为 null
 * @param creationTimeMillis 创建时间（epoch 毫秒）
 * @param lastAccessTimeMillis 最后访问时间（epoch 毫秒）
 */
public record AdminOpsSessionRow(
        String primaryId,
        String sessionId,
        String principalName,
        String username,
        long creationTimeMillis,
        long lastAccessTimeMillis) {}
