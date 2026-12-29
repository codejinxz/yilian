package io.github.codejinxz.yilian.common.dao.mybatis;

import io.github.codejinxz.yilian.common.logging.PartitionDefinition;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.time.Instant;
import java.util.List;

/**
 * 日志分区维护与过期清理 Mapper：SQL/DDL 在 {@code mapper/PartitionMaintenanceMapper.xml}。
 *
 * <p>表名与分区名会进入 {@code ${}} 片段，调用方只允许传入固定白名单与格式校验后的内部值，不接受用户输入。
 */
@Mapper
public interface PartitionMaintenanceMapper {

    /**
     * 列出指定表已存在的分区名。
     *
     * @param table 已校验的分区表名
     * @return 分区名列表
     */
    List<String> listPartitionNames(@Param("table") String table);

    /**
     * 统计指定表的 {@code p_future} 分区数量。
     *
     * @param table 已校验的分区表名
     * @return 存在返回大于 0
     */
    int countFuturePartition(@Param("table") String table);

    /**
     * 把 {@code p_future} 重组为缺失月份分区加新的 {@code p_future}。
     *
     * @param table 已校验的分区表名
     * @param partitions 已校验的待补分区定义，非空且按月份升序
     * @return 影响行数（DDL 通常为 0）
     */
    int reorganizeFuturePartition(
            @Param("table") String table,
            @Param("partitions") List<PartitionDefinition> partitions);

    /**
     * 删除指定表的过期月分区。
     *
     * @param table 已校验的分区表名
     * @param partitionName 已校验的分区名（{@code pYYYYMM}）
     * @return 影响行数（DDL 通常为 0）
     */
    int dropPartition(@Param("table") String table, @Param("partitionName") String partitionName);

    /**
     * 分批删除已过期的幂等占位记录。
     *
     * @param now 截止时间（{@code expires_at <= now} 视为过期）
     * @param limit 单批删除上限
     * @return 删除行数
     */
    int deleteExpiredIdempotencyRecords(@Param("now") Instant now, @Param("limit") int limit);

    /**
     * 清理找不到归属会话的 {@code spring_session_ATTRIBUTES} 孤儿行。
     *
     * @return 删除行数
     */
    int deleteOrphanSessionAttributes();
}
