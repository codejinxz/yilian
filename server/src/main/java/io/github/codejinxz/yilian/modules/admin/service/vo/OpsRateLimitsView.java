package io.github.codejinxz.yilian.modules.admin.service.vo;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

/**
 * 运维页限流投影整体（API §8.23）：items + 降级标记与提示。
 *
 * <p>Redis 不可用时降级为空列表加提示字段，HTTP 仍 200——限流观测是旁路读，不阻塞主链路， 数据可随时重建（缓存纪律：Redis 故障只降级、不拖垮读路径）。
 *
 * @param items 投影条目；降级时为空数组
 * @param degraded true 表示 Redis 不可用、数据不完整
 * @param hint 降级提示文案，正常为 null
 */
@Schema(description = "运维页限流投影")
public record OpsRateLimitsView(
        @Schema(description = "投影条目，空列表为 []") List<OpsRateLimitView> items,
        @Schema(description = "Redis 不可用降级标记") boolean degraded,
        @Schema(description = "降级提示，正常为 null") String hint) {

    /**
     * 正常投影。
     *
     * @param items 投影条目
     * @return 无降级标记的整体视图
     */
    public static OpsRateLimitsView ok(List<OpsRateLimitView> items) {
        return new OpsRateLimitsView(items == null ? List.of() : items, false, null);
    }

    /**
     * Redis 不可用的降级投影。
     *
     * @return 空列表加中文提示的整体视图
     */
    public static OpsRateLimitsView degradedProjection() {
        return new OpsRateLimitsView(List.of(), true, "Redis 不可用，限流计数暂不可见；主链路未受影响。");
    }
}
