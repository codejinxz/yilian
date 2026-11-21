package io.github.codejinxz.yilian.common.ratelimit;

import java.util.List;

/**
 * 限流键投影整体（运维页只读观测，API §8.23）。
 *
 * @param items 键快照列表；降级时为空列表
 * @param degraded true 表示 Redis 不可用、投影不完整
 */
public record RateLimitProjection(List<RateLimitSnapshot> items, boolean degraded) {

    /**
     * Redis 不可用的降级投影：空列表加标记，主链路不受影响。
     *
     * @return 降级投影
     */
    public static RateLimitProjection degradedProjection() {
        return new RateLimitProjection(List.of(), true);
    }
}
