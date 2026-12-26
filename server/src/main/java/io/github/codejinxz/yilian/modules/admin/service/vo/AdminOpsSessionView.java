package io.github.codejinxz.yilian.modules.admin.service.vo;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * 运维页会话视图（API §8.21）。
 *
 * <p>{@code sessionId} 是会话行主键 PRIMARY_ID，用作吊销路径参数；Cookie 凭据 SESSION_ID 只以摘要展示—— 完整会话 id 等于 refresh
 * 凭据本身，出接口或落审计都等于把可劫持凭据发给前台与日志表。
 *
 * @param sessionId 会话行主键（spring_session.PRIMARY_ID），吊销路径参数
 * @param sessionDigest 会话凭据摘要（SESSION_ID 前 8 位加省略号）
 * @param username 登录名（principal_name 经 users.username 归一，未映射回退 principal 原值）
 * @param ip 来源 IP；预留字段，当前会话属性未记录来源 IP，恒为 null
 * @param createdAt 会话创建时间（UTC ISO-8601）
 * @param lastAccessedAt 最后访问时间（UTC ISO-8601）
 */
@Schema(description = "运维页会话视图")
public record AdminOpsSessionView(
        @Schema(description = "会话行主键，吊销路径参数；非 Cookie 凭据 SESSION_ID") String sessionId,
        @Schema(description = "会话凭据摘要（前 8 位加省略号）") String sessionDigest,
        @Schema(description = "登录名") String username,
        @Schema(description = "来源 IP，预留恒为 null") String ip,
        @Schema(description = "创建时间（UTC）") String createdAt,
        @Schema(description = "最后访问时间（UTC）") String lastAccessedAt) {}
