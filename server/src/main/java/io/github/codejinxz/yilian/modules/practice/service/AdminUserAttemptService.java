package io.github.codejinxz.yilian.modules.practice.service;

import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView;

/** 管理端用户练习记录汇总：用户抽屉的指标、热区与最近作答。 */
public interface AdminUserAttemptService {

    /**
     * 某用户的练习记录汇总。
     *
     * <p>纯读用例：不落审计行；逐条原文查看经查看原文端点单独审计。
     *
     * @param userId 目标用户 id
     * @return 指标 + 近 30 天热区 + 最近作答
     */
    AdminUserAttemptSummaryView summary(long userId);
}
