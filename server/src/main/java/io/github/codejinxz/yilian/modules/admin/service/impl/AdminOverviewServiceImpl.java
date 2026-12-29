package io.github.codejinxz.yilian.modules.admin.service.impl;

import io.github.codejinxz.yilian.modules.admin.dao.AdminAuditLogQueryDao;
import io.github.codejinxz.yilian.modules.admin.dao.AdminOverviewQueryDao;
import io.github.codejinxz.yilian.modules.admin.dao.AuditActivityRow;
import io.github.codejinxz.yilian.modules.admin.dao.DailyActiveCountRow;
import io.github.codejinxz.yilian.modules.admin.service.AdminOverviewService;
import io.github.codejinxz.yilian.modules.admin.service.vo.AdminOverviewView;
import io.github.codejinxz.yilian.modules.admin.service.vo.AdminOverviewView.ActivityItem;
import io.github.codejinxz.yilian.modules.admin.service.vo.AdminOverviewView.DailyActivity;
import io.github.codejinxz.yilian.modules.admin.service.vo.AdminOverviewView.TodoItem;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 概览聚合实现：活跃口径 = 当日（UTC 日界）attempts 有提交记录的独立用户数；成本口径 = 当月 UTC 自然月 {@code
 * llm_usage.estimated_cost_micro_cny} 聚合后换算为两位小数 CNY（HALF_UP）。
 *
 * <p>题库元数据、模型目录等热点读当前直查库：容量小、频次低，口径正确优先于缓存收益。todos 为静态导航引导项，固定三条管理页入口 不接动态统计。
 */
@Service
public class AdminOverviewServiceImpl implements AdminOverviewService {

    /** 概览活动条数：admin_audit_log 倒序取 5 条。 */
    static final int ACTIVITY_LIMIT = 5;

    /** 近 7 天窗口长度（含今天）。 */
    static final int ACTIVE_WINDOW_DAYS = 7;

    private static final DateTimeFormatter DAY_FORMAT = DateTimeFormatter.ISO_LOCAL_DATE;

    private final AdminOverviewQueryDao adminOverviewQueryDao;
    private final AdminAuditLogQueryDao adminAuditLogQueryDao;
    private final Clock clock;
    private final int auditRetentionDays;

    /**
     * 注入只读统计 Dao、审计查询 Dao、全局 UTC 时钟与操作日志保留期。
     *
     * @param adminOverviewQueryDao 概览统计 Dao
     * @param adminAuditLogQueryDao 审计活动查询 Dao
     * @param clock 全局 UTC 时钟（测试可注入固定时钟）
     * @param auditRetentionDays 操作日志保留天数（分区表查询下界对齐该窗口）
     */
    public AdminOverviewServiceImpl(
            AdminOverviewQueryDao adminOverviewQueryDao,
            AdminAuditLogQueryDao adminAuditLogQueryDao,
            Clock clock,
            @Value("${yilian.log.operation-retention-days:365}") int auditRetentionDays) {
        this.adminOverviewQueryDao = adminOverviewQueryDao;
        this.adminAuditLogQueryDao = adminAuditLogQueryDao;
        this.clock = clock;
        this.auditRetentionDays = auditRetentionDays;
    }

    @Override
    @Transactional(readOnly = true)
    public AdminOverviewView overview() {
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, ZoneOffset.UTC);
        // 窗口 = 含今天在内的近 7 天：[today-6 00:00, 明日 00:00)，UTC 日界。
        Instant windowStart =
                today.minusDays(ACTIVE_WINDOW_DAYS - 1L).atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant windowEnd = today.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant todayStart = today.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant auditWindowStart = retentionWindowStart(now, auditRetentionDays);
        // 估算成本按月聚合：UTC 自然月 [月初, 次月初)。
        LocalDate monthStart = today.withDayOfMonth(1);
        Instant monthStartInstant = monthStart.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant nextMonthStartInstant =
                monthStart.plusMonths(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        long estimatedCostMicroCny =
                adminOverviewQueryDao.sumEstimatedCostMicroCnyBetween(
                        monthStartInstant, nextMonthStartInstant);

        return new AdminOverviewView(
                new AdminOverviewView.Metrics(
                        adminOverviewQueryDao.countUsers(),
                        adminOverviewQueryDao.countActiveUsersBetween(todayStart, windowEnd),
                        adminOverviewQueryDao.countAttempts(),
                        toCny(estimatedCostMicroCny)),
                fillMissingDays(
                        adminOverviewQueryDao.countDailyActiveUsersBetween(windowStart, windowEnd),
                        today),
                staticTodos(),
                recentActivity(auditWindowStart));
    }

    /**
     * 把查询到的计数行补齐成连续 7 天：缺数日期补 0，从旧到新排列，前端曲线不缺口。
     *
     * @param rows 按日期升序的计数行
     * @param today UTC 今天
     * @return 连续 7 天的活跃序列
     */
    private static List<DailyActivity> fillMissingDays(
            List<DailyActiveCountRow> rows, LocalDate today) {
        Map<String, Long> countByDate = new HashMap<>();
        for (DailyActiveCountRow row : rows) {
            countByDate.put(row.date(), row.count());
        }
        LocalDate windowStart = today.minusDays(ACTIVE_WINDOW_DAYS - 1L);
        List<DailyActivity> days = new ArrayList<>(ACTIVE_WINDOW_DAYS);
        for (int offset = 0; offset < ACTIVE_WINDOW_DAYS; offset++) {
            LocalDate day = windowStart.plusDays(offset);
            String key = DAY_FORMAT.format(day);
            days.add(new DailyActivity(key, countByDate.getOrDefault(key, 0L)));
        }
        return List.copyOf(days);
    }

    /**
     * 静态待办引导项：固定三条管理页导航入口（导入、生成、日志检索），不接动态统计。
     *
     * @return 引导项列表
     */
    private static List<TodoItem> staticTodos() {
        return List.of(
                new TodoItem("import", "导入题库", "uploads 页签", "/admin?tab=banks"),
                new TodoItem("generation", "出题与生成", "generation 页签", "/admin?tab=generation"),
                new TodoItem("logs", "检索操作与异常日志", "audit 页签", "/admin?tab=audit"));
    }

    /**
     * 最近管理活动：审计行组装成 {who/what/at}，对象缺失时不拼尾巴。
     *
     * @param from 分区键窗口下界（含），按操作日志保留期换算
     * @return 活动列表（倒序 5 条）
     */
    private List<ActivityItem> recentActivity(Instant from) {
        return adminAuditLogQueryDao.findRecent(from, ACTIVITY_LIMIT).stream()
                .map(this::toActivityItem)
                .toList();
    }

    /**
     * 计算分区表查询的保留窗口下界：按保留期回推，并对齐到当月一日。
     *
     * <p>分区按整月 DROP，对齐月初可保证仍留在现存分区里的保留期数据都能被查到，同时避免无界全分区扫描。
     *
     * @param now 当前时刻
     * @param retentionDays 保留天数
     * @return 窗口下界（UTC）
     */
    private static Instant retentionWindowStart(Instant now, int retentionDays) {
        return LocalDate.ofInstant(now, ZoneOffset.UTC)
                .minusDays(retentionDays)
                .withDayOfMonth(1)
                .atStartOfDay(ZoneOffset.UTC)
                .toInstant();
    }

    /**
     * 微元转元：1 CNY = 1e6 微元，保留两位小数并按 HALF_UP 取整。
     *
     * @param microCny 估算成本微元合计
     * @return 两位小数的 CNY 金额
     */
    private static BigDecimal toCny(long microCny) {
        return BigDecimal.valueOf(microCny).movePointLeft(6).setScale(2, RoundingMode.HALF_UP);
    }

    /**
     * 审计行转活动项。
     *
     * @param row 审计活动行
     * @return 活动项
     */
    private ActivityItem toActivityItem(AuditActivityRow row) {
        StringBuilder what = new StringBuilder(row.action());
        if (row.targetType() != null && !row.targetType().isBlank()) {
            what.append(" · ").append(row.targetType());
            if (row.targetId() != null && !row.targetId().isBlank()) {
                what.append(" ").append(row.targetId());
            }
        }
        return new ActivityItem(
                Long.toString(row.id()),
                row.actorName(),
                what.toString(),
                row.createdAt().toString());
    }
}
