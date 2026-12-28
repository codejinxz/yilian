package io.github.codejinxz.yilian.modules.practice.service.vo;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.Instant;
import java.util.List;

/**
 * 管理端用户抽屉的练习记录汇总：四项指标、近 30 天热区与最近作答。
 *
 * <p>items 的 zh/ref 经 attempts.sentence_version_id JOIN 题目内容快照取得（作答时版本， 非当前版本）；热区固定 30
 * 桶、升序排列末位为用户本地今天；指标日界与 streak 口径对齐练习端 today/analytics（用户 IANA 时区、最新判分行取分）。
 *
 * @param metrics 四项指标汇总
 * @param heat 近 30 天逐日作答数（升序，末位为用户本地今天）
 * @param items 最近作答（createdAt 倒序，最多 8 条）
 */
@Schema(description = "管理端用户练习记录汇总")
public record AdminUserAttemptSummaryView(
        @Schema(description = "四项指标") Metrics metrics,
        @Schema(description = "近 30 天逐日作答数（升序，末位为用户本地今天）") List<Integer> heat,
        @Schema(description = "最近作答（createdAt 倒序，最多 8 条）") List<Item> items) {
    /**
     * 四项指标；日界与 streak 口径同练习端 today（用户本地时区）。
     *
     * @param totalAttempts 累计答题数
     * @param avgScore 平均分（最新判分口径，四舍五入取整）；无得分判分为 null
     * @param activeDays30 近 30 天活跃天数（本地日界）
     * @param streakDays 连续练习天数（今天未练从昨天起算）
     */
    @Schema(description = "用户练习指标")
    public record Metrics(
            @Schema(description = "累计答题数") long totalAttempts,
            @Schema(description = "平均分（最新判分口径，四舍五入取整）；无得分判分为 null") Integer avgScore,
            @Schema(description = "近 30 天活跃天数（本地日界）") int activeDays30,
            @Schema(description = "连续练习天数（今天未练从昨天起算）") int streakDays) {}

    /**
     * 最近作答行；zh/ref 为作答时题目版本的快照内容。
     *
     * @param attemptId 提交 id
     * @param sentenceId 题目 ULID
     * @param zh 中文原句（作答时版本）
     * @param ref 参考译文（作答时版本）
     * @param mode 模式 CLOZE/FREE
     * @param kind 类型 FIRST/RETRY/REVEAL
     * @param score 最新判分分；REVEAL 或未判分为 null
     * @param createdAt 提交时间（ISO UTC）
     */
    @Schema(description = "最近作答行")
    public record Item(
            @Schema(description = "提交 id") String attemptId,
            @Schema(description = "题目 ULID") String sentenceId,
            @Schema(description = "中文原句（作答时版本）") String zh,
            @Schema(description = "参考译文（作答时版本）") String ref,
            @Schema(description = "模式 CLOZE/FREE") String mode,
            @Schema(description = "类型 FIRST/RETRY/REVEAL") String kind,
            @Schema(description = "最新判分分；REVEAL 或未判分为 null") Integer score,
            @Schema(description = "提交时间（ISO UTC）") Instant createdAt) {}
}
