package io.github.codejinxz.yilian.common.ratelimit;

/**
 * 限流键投影快照：单个滑动窗口 ZSET 的只读观测值（键格式 {@code yilian:{env}:ratelimit:{dimension}:{scene}:{target}}）。
 *
 * @param dimension 限流维度（ip/account）
 * @param scene 业务场景名
 * @param target 维度标识（客户端 IP 或账号）
 * @param count 窗口内请求数（ZCARD）
 * @param windowSeconds 窗口近似秒数（TTL−1，写入时 PEXPIRE=窗口+1s 兜底）；键无 TTL 或已过期时为 null
 */
public record RateLimitSnapshot(
        String dimension, String scene, String target, long count, Long windowSeconds) {}
