package io.github.codejinxz.yilian.common.logging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.github.codejinxz.yilian.common.dao.mybatis.PartitionMaintenanceMapper;
import io.github.codejinxz.yilian.common.storage.ObjectStorage;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.scheduling.annotation.Scheduled;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;

/**
 * {@link PartitionMaintenanceJob} 的清理分支单测：Mock Mapper，不启动 Spring 容器。
 *
 * <p>覆盖：过期边界参数语义（{@code expires_at <= ?} 含边界）、分批截断与循环收敛、 失败只记日志不上抛、调度注册存在性，以及 Mapper XML 的 SQL 口径。
 */
class PartitionMaintenanceJobTest {

    private final PartitionMaintenanceMapper partitionMaintenanceMapper =
            mock(PartitionMaintenanceMapper.class);

    private final ObjectStorage objectStorage = mock(ObjectStorage.class);

    private final PartitionMaintenanceJob job =
            new PartitionMaintenanceJob(partitionMaintenanceMapper, objectStorage, 365, 30);

    /** [AC-1] 清理传入执行时刻作为「expires_at <= 截止时间」的含边界参数（正好过期即删）。 */
    @Test
    void purgeUsesInclusiveExpiryBoundaryWithNowCutoff_ac1() {
        long before = System.currentTimeMillis();
        when(partitionMaintenanceMapper.deleteExpiredIdempotencyRecords(
                        any(Instant.class), anyInt()))
                .thenReturn(3);

        job.purgeExpiredIdempotencyRecords();

        ArgumentCaptor<Instant> captor = ArgumentCaptor.forClass(Instant.class);
        verify(partitionMaintenanceMapper)
                .deleteExpiredIdempotencyRecords(captor.capture(), eq(500));
        long cutoff = captor.getValue().toEpochMilli();
        // 截止时间必须是清理执行时刻附近（允许 1 秒调度误差），未过期记录（expires_at > cutoff）不会被命中。
        assertThat(cutoff).isBetween(before - 1_000, System.currentTimeMillis() + 1_000);
    }

    /** [AC-1] Mapper XML 使用 expires_at <= now 的含边界语义，与惰性清理口径一致。 */
    @Test
    void purgeMapperSqlUsesInclusiveExpiryBoundary_ac1() throws IOException {
        try (InputStream input =
                getClass().getResourceAsStream("/mapper/PartitionMaintenanceMapper.xml")) {
            assertThat(input).isNotNull();
            String xml = new String(input.readAllBytes(), StandardCharsets.UTF_8);
            assertThat(xml)
                    .contains("DELETE FROM idempotency_record")
                    .contains("WHERE expires_at &lt;= #{now}")
                    .contains("LIMIT #{limit}");
        }
    }

    /** [AC-1] 批满 500 触发下一批，直到批不满为止；清理量跨批累加。 */
    @Test
    void purgeLoopsWhileBatchIsFull_ac1() {
        when(partitionMaintenanceMapper.deleteExpiredIdempotencyRecords(
                        any(Instant.class), anyInt()))
                .thenReturn(500)
                .thenReturn(0);

        job.purgeExpiredIdempotencyRecords();

        verify(partitionMaintenanceMapper, times(2))
                .deleteExpiredIdempotencyRecords(any(Instant.class), eq(500));
    }

    /** [AC-1] 批不满即收敛：单批 123 行只发一条 DELETE，不做多余空删。 */
    @Test
    void purgeStopsWhenBatchIsNotFull_ac1() {
        when(partitionMaintenanceMapper.deleteExpiredIdempotencyRecords(
                        any(Instant.class), anyInt()))
                .thenReturn(123);

        job.purgeExpiredIdempotencyRecords();

        verify(partitionMaintenanceMapper, times(1))
                .deleteExpiredIdempotencyRecords(any(Instant.class), eq(500));
    }

    /** [AC-1] 单轮有 200 批硬上限：持续批满时最多 10 万行，剩余留给下个半周期（防御异常积压拖死调度）。 */
    @Test
    void purgeCapsBatchesPerRound_ac1() {
        when(partitionMaintenanceMapper.deleteExpiredIdempotencyRecords(
                        any(Instant.class), anyInt()))
                .thenReturn(500);

        job.purgeExpiredIdempotencyRecords();

        verify(partitionMaintenanceMapper, times(200))
                .deleteExpiredIdempotencyRecords(any(Instant.class), eq(500));
    }

    /** [AC-1] 数据库不可用时失败关闭不上抛：只记日志，等下个周期重试（与分区维护同口径）。 */
    @Test
    void purgeSwallowsDatabaseFailure_ac1() {
        when(partitionMaintenanceMapper.deleteExpiredIdempotencyRecords(
                        any(Instant.class), anyInt()))
                .thenThrow(new DataAccessResourceFailureException("db down"));

        assertThatCode(() -> job.purgeExpiredIdempotencyRecords()).doesNotThrowAnyException();
    }

    /** [AC-1] 零清理量不打日志：半周期空跑是常态，不制造日志噪音（删 0 行时仍会执行一次）。 */
    @Test
    void purgeIssuesSingleDeleteEvenWhenNothingExpired_ac1() {
        when(partitionMaintenanceMapper.deleteExpiredIdempotencyRecords(
                        any(Instant.class), anyInt()))
                .thenReturn(0);

        job.purgeExpiredIdempotencyRecords();

        verify(partitionMaintenanceMapper, times(1))
                .deleteExpiredIdempotencyRecords(any(Instant.class), eq(500));
    }

    /** [AC-1] 调度注册断言：三个 @Scheduled 方法在位，幂等清理为半小时级 fixedDelay。 */
    @Test
    void scheduledMethodsAreRegistered_ac1() throws Exception {
        var maintain = PartitionMaintenanceJob.class.getMethod("maintain");
        var purge = PartitionMaintenanceJob.class.getMethod("purgeExpiredIdempotencyRecords");
        var cleanup = PartitionMaintenanceJob.class.getMethod("cleanupExpiredMultipartSessions");

        assertThat(maintain.isAnnotationPresent(Scheduled.class)).isTrue();
        Scheduled purgeSchedule = purge.getAnnotation(Scheduled.class);
        assertThat(purgeSchedule).isNotNull();
        // fixedDelay 30 分钟：串行调度不与自身重叠，是可重入的一部分。
        assertThat(purgeSchedule.fixedDelay()).isEqualTo(30 * 60 * 1000L);
        // [AC-5] 分片会话清扫同样在位，小时级 fixedDelay。
        Scheduled cleanupSchedule = cleanup.getAnnotation(Scheduled.class);
        assertThat(cleanupSchedule).isNotNull();
        assertThat(cleanupSchedule.fixedDelay()).isEqualTo(60 * 60 * 1000L);
    }

    /** [AC-5] 分片会话清扫委托给对象存储，截止时刻 = 执行时刻 - 24h 保鲜期。 */
    @Test
    void cleanupDelegatesToStorageWithTtlCutoff_ac5() {
        long before = System.currentTimeMillis();
        when(objectStorage.cleanupExpiredMultipartSessions(any(Instant.class))).thenReturn(2);

        job.cleanupExpiredMultipartSessions();

        ArgumentCaptor<Instant> captor = ArgumentCaptor.forClass(Instant.class);
        verify(objectStorage).cleanupExpiredMultipartSessions(captor.capture());
        long cutoffEpoch = captor.getValue().toEpochMilli();
        long expectedCutoff = before - Duration.ofHours(24).toMillis();
        assertThat(cutoffEpoch).isBetween(expectedCutoff - 1_000, expectedCutoff + 1_000);
    }

    /** [AC-5] 存储清理失败只记日志不上抛：清扫失败不影响同实例的其他调度职责。 */
    @Test
    void cleanupSwallowsStorageFailure_ac5() {
        when(objectStorage.cleanupExpiredMultipartSessions(any(Instant.class)))
                .thenThrow(new DataAccessResourceFailureException("storage down"));

        assertThatCode(() -> job.cleanupExpiredMultipartSessions()).doesNotThrowAnyException();
    }

    /** [AC-V11-1] 孤儿属性行清理委托 Mapper 反连接 DELETE。 */
    @Test
    void orphanPurgeIssuesAntiJoinDelete_v11() {
        when(partitionMaintenanceMapper.deleteOrphanSessionAttributes()).thenReturn(7);

        job.purgeOrphanSessionAttributes();

        verify(partitionMaintenanceMapper).deleteOrphanSessionAttributes();
    }

    /** [AC-V11-1] 孤儿清理零命中是常态：仍然只发一条 DELETE，不打日志噪音。 */
    @Test
    void orphanPurgeIssuesSingleDeleteWhenNothingOrphaned_v11() {
        when(partitionMaintenanceMapper.deleteOrphanSessionAttributes()).thenReturn(0);

        job.purgeOrphanSessionAttributes();

        verify(partitionMaintenanceMapper, times(1)).deleteOrphanSessionAttributes();
    }

    /** [AC-V11-1] 孤儿清理失败只记日志不上抛：与幂等清理、分片清扫同口径，下周期重试。 */
    @Test
    void orphanPurgeSwallowsDatabaseFailure_v11() {
        when(partitionMaintenanceMapper.deleteOrphanSessionAttributes())
                .thenThrow(new DataAccessResourceFailureException("db down"));

        assertThatCode(() -> job.purgeOrphanSessionAttributes()).doesNotThrowAnyException();
    }

    /** [AC-V11-1] 调度注册断言补充：孤儿清理在位，小时级 fixedDelay（与分片清扫同频）。 */
    @Test
    void orphanPurgeIsScheduledHourly_v11() throws Exception {
        var purge = PartitionMaintenanceJob.class.getMethod("purgeOrphanSessionAttributes");

        Scheduled schedule = purge.getAnnotation(Scheduled.class);
        assertThat(schedule).isNotNull();
        assertThat(schedule.fixedDelay()).isEqualTo(60 * 60 * 1000L);
    }

    /** 分区维护按白名单表名读取分区元数据；已有 p_future 时按缺失月份重组并生成合法分区定义。 */
    @Test
    void maintainReorganizesFuturePartitionWithValidatedDefinitions() {
        java.time.YearMonth current = java.time.YearMonth.now(java.time.ZoneOffset.UTC);
        java.time.format.DateTimeFormatter formatter =
                java.time.format.DateTimeFormatter.ofPattern("yyyyMM");
        String currentName = "p" + current.format(formatter);
        when(partitionMaintenanceMapper.listPartitionNames("admin_audit_log"))
                .thenReturn(java.util.List.of(currentName, "p_future"));
        when(partitionMaintenanceMapper.listPartitionNames("error_log"))
                .thenReturn(java.util.List.of(currentName, "p_future"));
        when(partitionMaintenanceMapper.countFuturePartition(any())).thenReturn(1);

        job.maintain();

        ArgumentCaptor<java.util.List<PartitionDefinition>> captor =
                ArgumentCaptor.forClass((Class) java.util.List.class);
        verify(partitionMaintenanceMapper)
                .reorganizeFuturePartition(eq("admin_audit_log"), captor.capture());
        assertThat(captor.getValue()).hasSize(3);
        assertThat(captor.getValue())
                .allSatisfy(
                        definition -> {
                            assertThat(definition.name()).matches("p\\d{6}");
                            assertThat(definition.upperBoundDate()).matches("\\d{4}-\\d{2}-\\d{2}");
                        });
        verify(partitionMaintenanceMapper, times(2)).reorganizeFuturePartition(any(), anyList());
    }
}
