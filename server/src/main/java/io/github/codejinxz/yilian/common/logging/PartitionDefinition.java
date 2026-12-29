package io.github.codejinxz.yilian.common.logging;

/**
 * 预建月分区定义（供分区重组 DDL 使用）。
 *
 * <p>分区名与上界日期都由服务端按 {@code YearMonth} 生成并通过固定格式校验，不接受外部输入。
 *
 * @param name 分区名，格式 {@code pYYYYMM}
 * @param upperBoundDate 分区上界日期，格式 {@code YYYY-MM-DD}（下月一日）
 */
public record PartitionDefinition(String name, String upperBoundDate) {}
