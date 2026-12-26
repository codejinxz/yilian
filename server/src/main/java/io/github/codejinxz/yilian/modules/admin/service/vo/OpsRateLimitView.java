package io.github.codejinxz.yilian.modules.admin.service.vo;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * 运维页限流计数投影单条（API §8.23）。
 *
 * <p>来源是 Redis {@code ratelimit} 键（ZSET 滑动窗口）的只读投影，不是 SQL 数据； 限流阈值不存储在 Redis，因此只回计数与窗口近似值。
 *
 * @param dimension 限流维度（ip/account）
 * @param scene 业务场景名（如 login）
 * @param target 维度标识（客户端 IP 或账号）
 * @param count 窗口内请求数（ZCARD）
 * @param windowSeconds 窗口近似秒数（TTL−1，写入时 PEXPIRE=窗口+1s 兜底）；键已过期或无 TTL 时为 null
 */
@Schema(description = "运维页限流计数投影")
public record OpsRateLimitView(
        @Schema(description = "限流维度 ip/account") String dimension,
        @Schema(description = "业务场景名") String scene,
        @Schema(description = "维度标识（IP 或账号）") String target,
        @Schema(description = "窗口内请求数") long count,
        @Schema(description = "窗口近似秒数（TTL−1），可空") Long windowSeconds) {}
