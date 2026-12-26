package io.github.codejinxz.yilian.modules.practice.dao;

import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView.Item;

import java.util.List;

/**
 * 管理端用户练习记录汇总查询 Dao（MyBatis 只读）：指标聚合与最近作答 JOIN 题目版本。
 *
 * <p>complex query/统计归 MyBatis（§3.1）；streak 与热区的逐日聚合复用练习端 {@link AttemptDao#findByUserBetween}
 * 的内存聚合口径，不在 SQL 里重复实现。
 */
public interface AdminUserAttemptQueryDao {

    /**
     * 用户累计答题数。
     *
     * @param userId 用户 id
     * @return attempts 总行数
     */
    long countByUser(long userId);

    /**
     * 用户平均分（最新判分口径）。
     *
     * @param userId 用户 id
     * @return 各提交最新判分行的得分平均（四舍五入取整）；无得分判分为 null
     */
    Integer avgLatestScore(long userId);

    /**
     * 用户最近作答行（createdAt 倒序取前 N 条）。
     *
     * @param userId 用户 id
     * @param limit 最多条数
     * @return 作答行，含作答时版本的 zh/ref 与最新判分分
     */
    List<Item> findRecentItems(long userId, int limit);
}
