package io.github.codejinxz.yilian.common.logging;

import io.github.codejinxz.yilian.common.dao.mybatis.PartitionMaintenanceMapper;
import io.github.codejinxz.yilian.common.storage.ObjectStorage;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 审计/异常日志的分区维护：预建未来月份，按保留期 DROP PARTITION。
 *
 * <p>两张表按 {@code created_at} 月分区；应用层不做行级 DELETE。任务可重入：分区已存在时跳过，
 * 单表失败只记日志，不阻塞调度。保留期按“整月粒度”执行：只有分区上界不晚于截止日才删除。
 *
 * <p>过期幂等占位记录的清理也并入本类：{@code idempotency_record} 未分区， 只能行级 DELETE；复用同一调度入口避免另起炉灶。
 *
 * <p>分片上传会话的过期回收同样并入： 本地存储的会话映射在内存、分片在临时目录，废弃后无人回收会持续泄漏； 云实现的默认方法是无操作，由其生命周期规则管理。
 *
 * <p>spring_session_ATTRIBUTES 的孤儿 BLOB 回收也并入（V11）：V10 删除其物理外键（含 ON DELETE
 * CASCADE）后，会话行被删而属性行残留时无自动回收。清理是反连接 DELETE （属性行 LEFT JOIN 会话行，无命中即孤儿），可重入、失败只记日志；索引无需新增—— 属性行 PK
 * 左前缀即驱动侧扫描键，会话行 PK 即被探测侧等值键。
 */
@Component
public class PartitionMaintenanceJob {

    private static final Logger log = LoggerFactory.getLogger(PartitionMaintenanceJob.class);

    private static final int FUTURE_MONTHS = 3;

    /** 分区维护只允许操作内部固定的两张分区表，表名进入 DDL 模板前必须命中白名单。 */
    private static final Set<String> PARTITIONED_TABLES = Set.of("admin_audit_log", "error_log");

    /** 本任务预建的月分区名固定为 pYYYYMM。 */
    private static final Pattern PARTITION_NAME_PATTERN = Pattern.compile("p\\d{6}");

    /** 分区上界日期固定为 ISO 日期 YYYY-MM-DD。 */
    private static final Pattern UPPER_BOUND_DATE_PATTERN = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");

    private static final DateTimeFormatter PARTITION_MONTH_FORMAT =
            DateTimeFormatter.ofPattern("yyyyMM");

    /** 幂等记录单批删除上限：限制单条 DELETE 的持锁时长与 binlog 压力，循环清到批不满即止。 */
    private static final int IDEMPOTENCY_PURGE_BATCH_SIZE = 500;

    /** 幂等记录单轮最大批数（500 × 200 = 10 万行）：异常积压时分轮清理，不拖死调度线程； 剩余部分等下一个半周期继续，清理本身永远追得上（幂等记录 24h 过期）。 */
    private static final int IDEMPOTENCY_PURGE_MAX_BATCHES = 200;

    /** 分片会话保鲜期：超过 24 小时未完成的会话视为废弃。 */
    static final Duration MULTIPART_SESSION_TTL = Duration.ofHours(24);

    private final PartitionMaintenanceMapper partitionMaintenanceMapper;
    private final ObjectStorage objectStorage;
    private final int auditRetentionDays;
    private final int errorRetentionDays;

    /**
     * 注入分区维护 Mapper、对象存储与保留期配置。
     *
     * @param partitionMaintenanceMapper MyBatis 分区维护 Mapper
     * @param objectStorage 对象存储（分片会话清理委托给实现，云实现默认无操作）
     * @param auditRetentionDays 操作日志保留天数，默认 365
     * @param errorRetentionDays 异常日志保留天数，默认 30
     */
    public PartitionMaintenanceJob(
            PartitionMaintenanceMapper partitionMaintenanceMapper,
            ObjectStorage objectStorage,
            @Value("${yilian.log.operation-retention-days:365}") int auditRetentionDays,
            @Value("${yilian.log.error-retention-days:30}") int errorRetentionDays) {
        this.partitionMaintenanceMapper = partitionMaintenanceMapper;
        this.objectStorage = objectStorage;
        this.auditRetentionDays = auditRetentionDays;
        this.errorRetentionDays = errorRetentionDays;
    }

    /** 每天凌晨维护一次；任何一张表失败只记日志，下次调度重试。 */
    @Scheduled(cron = "${yilian.log.partition-maintenance-cron:0 20 3 * * *}")
    public void maintain() {
        try {
            maintainTable("admin_audit_log", auditRetentionDays);
        } catch (RuntimeException exception) {
            log.error("failed to maintain admin_audit_log partitions", exception);
        }
        try {
            maintainTable("error_log", errorRetentionDays);
        } catch (RuntimeException exception) {
            log.error("failed to maintain error_log partitions", exception);
        }
    }

    /**
     * 每半小时清理一次过期幂等占位记录。
     *
     * <p>可重入性三重保证：{@code fixedDelay} 串行调度不与自身重叠；DELETE 本身幂等， 即便被并发触发
     * （如未来多入口调用）也只是多删一次空集，不会报错；分批循环以「批不满」收敛， 单轮有最大批数兜底。 失败只记日志，下个周期重试。
     */
    @Scheduled(fixedDelay = 30 * 60 * 1000L, initialDelay = 10 * 60 * 1000L)
    public void purgeExpiredIdempotencyRecords() {
        try {
            long total = 0;
            for (int batch = 0; batch < IDEMPOTENCY_PURGE_MAX_BATCHES; batch++) {
                int removed =
                        partitionMaintenanceMapper.deleteExpiredIdempotencyRecords(
                                Instant.now(), IDEMPOTENCY_PURGE_BATCH_SIZE);
                total += removed;
                if (removed < IDEMPOTENCY_PURGE_BATCH_SIZE) {
                    break;
                }
            }
            if (total > 0) {
                log.info("purged {} expired idempotency records", total);
            }
        } catch (RuntimeException exception) {
            log.error("failed to purge expired idempotency records", exception);
        }
    }

    /**
     * 每小时回收一次超过 24h 的分片上传会话：内存映射与磁盘临时分片一并清理。
     *
     * <p>可重入：清理本身幂等（移除映射/删目录对已消失资源是空操作）；fixedDelay 串行调度不自我叠加； 失败只记日志，下个周期重试。
     */
    @Scheduled(fixedDelay = 60 * 60 * 1000L, initialDelay = 20 * 60 * 1000L)
    public void cleanupExpiredMultipartSessions() {
        try {
            int removed =
                    objectStorage.cleanupExpiredMultipartSessions(
                            Instant.now().minus(MULTIPART_SESSION_TTL));
            if (removed > 0) {
                log.info("cleaned up {} expired multipart upload sessions", removed);
            }
        } catch (RuntimeException exception) {
            log.error("failed to cleanup expired multipart upload sessions", exception);
        }
    }

    /**
     * 每小时清理一次 spring_session_ATTRIBUTES 的孤儿属性行（V11，表名精确拼写见 V12）。
     *
     * <p>可重入：DELETE 幂等，对不存在孤儿是空操作；fixedDelay 串行调度不自我叠加。失败只记日志， 下个周期重试。与分片会话清扫同频（小时级）：两者都是
     * 「异常残留的兜底清扫」，常态零工作量。
     */
    @Scheduled(fixedDelay = 60 * 60 * 1000L, initialDelay = 25 * 60 * 1000L)
    public void purgeOrphanSessionAttributes() {
        try {
            int removed = partitionMaintenanceMapper.deleteOrphanSessionAttributes();
            if (removed > 0) {
                log.info("purged {} orphan spring_session_ATTRIBUTES rows", removed);
            }
        } catch (RuntimeException exception) {
            log.error("failed to purge orphan spring_session_ATTRIBUTES rows", exception);
        }
    }

    /**
     * 单表维护：先补未来分区，再删除过期分区。
     *
     * @param table 表名，只允许内部常量
     * @param retentionDays 保留天数
     */
    private void maintainTable(String table, int retentionDays) {
        String validatedTable = requirePartitionedTable(table);
        Map<YearMonth, String> partitions = loadPartitions(validatedTable);
        YearMonth current = YearMonth.now(ZoneOffset.UTC);
        List<YearMonth> missing = new ArrayList<>();
        for (int offset = 1; offset <= FUTURE_MONTHS; offset++) {
            YearMonth month = current.plusMonths(offset);
            if (!partitions.containsKey(month)) {
                missing.add(month);
            }
        }
        if (!missing.isEmpty()) {
            createFuturePartitions(validatedTable, missing);
        }
        dropExpiredPartitions(validatedTable, partitions, retentionDays);
    }

    /**
     * 读取月分区名称并按 yyyyMM 解析为月份；p_future 与非本任务命名的分区忽略。
     *
     * @param table 已校验的表名
     * @return 月份到分区名的映射
     */
    private Map<YearMonth, String> loadPartitions(String table) {
        List<String> names = partitionMaintenanceMapper.listPartitionNames(table);
        Map<YearMonth, String> partitions = new LinkedHashMap<>();
        for (String name : names) {
            if (name == null || !name.startsWith("p") || "p_future".equals(name)) {
                continue;
            }
            try {
                YearMonth month = YearMonth.parse(name.substring(1), PARTITION_MONTH_FORMAT);
                partitions.put(month, requirePartitionName(name));
            } catch (RuntimeException ignored) {
                // 非本任务命名的分区不参与计算。
            }
        }
        return partitions;
    }

    /**
     * 把 p_future 重组为“缺失月份 + p_future”，避免插入落到 MAXVALUE 后无法再 ADD PARTITION。
     *
     * @param table 已校验的表名
     * @param missing 待补月份，按升序
     */
    private void createFuturePartitions(String table, List<YearMonth> missing) {
        if (partitionMaintenanceMapper.countFuturePartition(table) == 0) {
            // 没有 p_future 时不冒险重建，留给人工处理。
            log.warn("skip partition creation for {}: p_future missing", table);
            return;
        }
        List<PartitionDefinition> definitions = new ArrayList<>(missing.size());
        for (YearMonth month : missing) {
            String name = "p" + month.format(PARTITION_MONTH_FORMAT);
            String upperBoundDate = month.plusMonths(1).atDay(1).toString();
            definitions.add(
                    new PartitionDefinition(
                            requirePartitionName(name), requireUpperBoundDate(upperBoundDate)));
        }
        partitionMaintenanceMapper.reorganizeFuturePartition(table, definitions);
        log.info("created {} partitions for {}", missing.size(), table);
    }

    /**
     * 删除上界不晚于保留截止日的整月分区；不做行级 DELETE。
     *
     * @param table 已校验的表名
     * @param partitions 已有分区
     * @param retentionDays 保留天数
     */
    private void dropExpiredPartitions(
            String table, Map<YearMonth, String> partitions, int retentionDays) {
        LocalDate cutoff = LocalDate.now(ZoneOffset.UTC).minusDays(retentionDays);
        for (Map.Entry<YearMonth, String> entry : partitions.entrySet()) {
            LocalDate upperBound = entry.getKey().plusMonths(1).atDay(1);
            if (!upperBound.isAfter(cutoff)) {
                String partitionName = entry.getValue();
                try {
                    partitionMaintenanceMapper.dropPartition(
                            table, requirePartitionName(partitionName));
                    log.info("dropped expired partition {} from {}", partitionName, table);
                } catch (RuntimeException exception) {
                    log.error(
                            "failed to drop partition {} from {}", partitionName, table, exception);
                }
            }
        }
    }

    /**
     * 校验分区表名命中内部白名单。
     *
     * @param table 表名
     * @return 原表名
     * @throws IllegalArgumentException 表名不在白名单内
     */
    private static String requirePartitionedTable(String table) {
        if (!PARTITIONED_TABLES.contains(table)) {
            throw new IllegalArgumentException("不允许维护的分区表: " + table);
        }
        return table;
    }

    /**
     * 校验分区名为 pYYYYMM 形态，防止异常元数据进入 DDL 标识符片段。
     *
     * @param partitionName 分区名
     * @return 原分区名
     * @throws IllegalArgumentException 分区名格式不合法
     */
    private static String requirePartitionName(String partitionName) {
        if (partitionName == null || !PARTITION_NAME_PATTERN.matcher(partitionName).matches()) {
            throw new IllegalArgumentException("非法分区名: " + partitionName);
        }
        return partitionName;
    }

    /**
     * 校验分区上界日期为 YYYY-MM-DD 形态。
     *
     * @param upperBoundDate 上界日期
     * @return 原日期串
     * @throws IllegalArgumentException 日期格式不合法
     */
    private static String requireUpperBoundDate(String upperBoundDate) {
        if (upperBoundDate == null || !UPPER_BOUND_DATE_PATTERN.matcher(upperBoundDate).matches()) {
            throw new IllegalArgumentException("非法分区上界日期: " + upperBoundDate);
        }
        return upperBoundDate;
    }
}
