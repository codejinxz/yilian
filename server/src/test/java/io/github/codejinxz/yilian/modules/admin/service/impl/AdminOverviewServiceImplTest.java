package io.github.codejinxz.yilian.modules.admin.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.github.codejinxz.yilian.modules.admin.dao.AdminAuditLogQueryDao;
import io.github.codejinxz.yilian.modules.admin.dao.AdminOverviewQueryDao;
import io.github.codejinxz.yilian.modules.admin.dao.AuditActivityRow;
import io.github.codejinxz.yilian.modules.admin.dao.DailyActiveCountRow;
import io.github.codejinxz.yilian.modules.admin.service.vo.AdminOverviewView;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

/** 概览聚合实现纯单测 [AC-4]：指标口径、当月 UTC 成本聚合（两位小数 HALF_UP）、近 7 天补 0、 静态待办与审计活动的 what 组装；时钟固定，窗口断言可确定。 */
class AdminOverviewServiceImplTest {

    private static final Instant NOW = Instant.parse("2026-10-31T03:15:00Z");

    private final AdminOverviewQueryDao overviewQueryDao = mock(AdminOverviewQueryDao.class);

    private final AdminAuditLogQueryDao auditLogQueryDao = mock(AdminAuditLogQueryDao.class);

    private final AdminOverviewServiceImpl service = serviceAt(NOW);

    /**
     * 构造被测服务并注入固定时钟，窗口与日期断言可确定。
     *
     * @param now 固定时刻
     * @return 时钟固定的被测服务
     */
    private AdminOverviewServiceImpl serviceAt(Instant now) {
        return new AdminOverviewServiceImpl(
                overviewQueryDao, auditLogQueryDao, Clock.fixed(now, ZoneOffset.UTC), 365);
    }

    /** [AC-4] 指标、当月成本与近 7 天：成本取 UTC 自然月微元聚合，缺数日期补 0，日期从旧到新连续 7 天。 */
    @Test
    void overviewFillsMissingDaysAndAggregatesMonthlyCost_ac4() {
        // 今天 = 2026-10-31（UTC）；窗口 = [2026-10-25 00:00, 2026-11-01 00:00)。
        when(overviewQueryDao.countUsers()).thenReturn(12L);
        when(overviewQueryDao.countAttempts()).thenReturn(456L);
        when(overviewQueryDao.countActiveUsersBetween(
                        Instant.parse("2026-10-31T00:00:00Z"),
                        Instant.parse("2026-11-01T00:00:00Z")))
                .thenReturn(3L);
        when(overviewQueryDao.sumEstimatedCostMicroCnyBetween(
                        Instant.parse("2026-10-01T00:00:00Z"),
                        Instant.parse("2026-11-01T00:00:00Z")))
                .thenReturn(28_460_000L);
        when(overviewQueryDao.countDailyActiveUsersBetween(
                        Instant.parse("2026-10-25T00:00:00Z"),
                        Instant.parse("2026-11-01T00:00:00Z")))
                .thenReturn(
                        List.of(
                                new DailyActiveCountRow("2026-10-29", 5L),
                                new DailyActiveCountRow("2026-10-31", 2L)));

        var overview = service.overview();

        assertThat(overview.metrics().totalUsers()).isEqualTo(12L);
        assertThat(overview.metrics().activeToday()).isEqualTo(3L);
        assertThat(overview.metrics().totalAttempts()).isEqualTo(456L);
        assertThat(overview.metrics().estimatedCost()).isEqualTo(new BigDecimal("28.46"));

        assertThat(overview.active7d()).hasSize(7);
        assertThat(overview.active7d().get(0).date()).isEqualTo("2026-10-25");
        assertThat(overview.active7d().get(0).count()).isZero();
        assertThat(overview.active7d().get(4))
                .isEqualTo(new AdminOverviewView.DailyActivity("2026-10-29", 5L));
        assertThat(overview.active7d().get(5).count()).isZero();
        assertThat(overview.active7d().get(6).date()).isEqualTo("2026-10-31");
        assertThat(overview.active7d().get(6).count()).isEqualTo(2L);

        // 静态待办导航项：固定管理页入口，不依赖动态统计。
        assertThat(overview.todos()).isNotEmpty();
        assertThat(overview.todos().get(0).href()).startsWith("/admin?tab=");
    }

    /** [AC-4] 成本取整：微元按 1e6 换算为 CNY，两位小数 HALF_UP；无用量归 0.00。 */
    @Test
    void overviewFormatsCostWithTwoDecimalsHalfUp_ac4() {
        when(overviewQueryDao.countUsers()).thenReturn(0L);
        when(overviewQueryDao.countAttempts()).thenReturn(0L);
        when(overviewQueryDao.countActiveUsersBetween(any(), any())).thenReturn(0L);
        when(overviewQueryDao.countDailyActiveUsersBetween(any(), any())).thenReturn(List.of());

        when(overviewQueryDao.sumEstimatedCostMicroCnyBetween(any(), any())).thenReturn(0L);
        assertThat(service.overview().metrics().estimatedCost()).isEqualTo(new BigDecimal("0.00"));
        assertThat(service.overview().metrics().estimatedCost().scale()).isEqualTo(2);

        when(overviewQueryDao.sumEstimatedCostMicroCnyBetween(any(), any())).thenReturn(5_000L);
        assertThat(service.overview().metrics().estimatedCost()).isEqualTo(new BigDecimal("0.01"));

        when(overviewQueryDao.sumEstimatedCostMicroCnyBetween(any(), any()))
                .thenReturn(28_465_000L);
        assertThat(service.overview().metrics().estimatedCost()).isEqualTo(new BigDecimal("28.47"));
    }

    /** [AC-4] 跨年月份仍按 UTC 自然月 [月初, 次月初) 聚合。 */
    @Test
    void overviewQueriesUtcNaturalMonthAcrossYearBoundary_ac4() {
        when(overviewQueryDao.countUsers()).thenReturn(0L);
        when(overviewQueryDao.countAttempts()).thenReturn(0L);
        when(overviewQueryDao.countActiveUsersBetween(any(), any())).thenReturn(0L);
        when(overviewQueryDao.countDailyActiveUsersBetween(any(), any())).thenReturn(List.of());
        when(auditLogQueryDao.findRecent(any(), anyInt())).thenReturn(List.of());
        when(overviewQueryDao.sumEstimatedCostMicroCnyBetween(
                        Instant.parse("2026-12-01T00:00:00Z"),
                        Instant.parse("2027-01-01T00:00:00Z")))
                .thenReturn(1_234_000L);

        var overview = serviceAt(Instant.parse("2026-12-15T23:59:59Z")).overview();

        assertThat(overview.metrics().estimatedCost()).isEqualTo(new BigDecimal("1.23"));
    }

    /** [AC-4] 活动：审计行组装成 {id 字符串化, who, what=action+对象, at=ISO}，倒序 5 条内不越界。 */
    @Test
    void overviewComposesActivityFromAuditRows_ac2() {
        when(overviewQueryDao.countUsers()).thenReturn(0L);
        when(overviewQueryDao.countAttempts()).thenReturn(0L);
        when(overviewQueryDao.countActiveUsersBetween(any(), any())).thenReturn(0L);
        when(overviewQueryDao.countDailyActiveUsersBetween(any(), any())).thenReturn(List.of());
        // 保留期 365 天回推并对齐月初：NOW=2026-10-31 → 下界 2025-10-01T00:00Z。
        when(auditLogQueryDao.findRecent(Instant.parse("2025-10-01T00:00:00Z"), 5))
                .thenReturn(
                        List.of(
                                new AuditActivityRow(
                                        9L,
                                        "admin",
                                        "USER_ROLE_CHANGE",
                                        "user",
                                        "7",
                                        Instant.parse("2026-10-31T02:00:00Z")),
                                new AuditActivityRow(
                                        8L,
                                        "admin",
                                        "INVITE_CREATE",
                                        null,
                                        null,
                                        Instant.parse("2026-10-31T01:00:00Z"))));

        var overview = service.overview();

        assertThat(overview.activity()).hasSize(2);
        assertThat(overview.activity().get(0).id()).isEqualTo("9");
        assertThat(overview.activity().get(0).who()).isEqualTo("admin");
        assertThat(overview.activity().get(0).what()).isEqualTo("USER_ROLE_CHANGE · user 7");
        assertThat(overview.activity().get(0).at()).isEqualTo("2026-10-31T02:00:00Z");
        // 对象缺失时只给动作名，不拼空尾巴。
        assertThat(overview.activity().get(1).what()).isEqualTo("INVITE_CREATE");
    }
}
