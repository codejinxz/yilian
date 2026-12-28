package io.github.codejinxz.yilian.modules.upload.entity;

/**
 * 导入行状态，对应 {@code import_batch_rows.status}。
 *
 * <p>行级失败只标 INVALID、不改批次状态：部分行失败时其余 VALID 行仍可入库； INVALID 行在 commit 时被跳过，仍是 INVALID。
 */
public enum ImportBatchRowStatus {

    /** 校验通过，等待 commit 入库。 */
    VALID,

    /** 校验失败，错误码在 error_codes；不参与 commit。 */
    INVALID,

    /** 已入库，回写了 sentence_id / sentence_version_id。 */
    IMPORTED,

    /** commit 时被跳过的行；当前流程不产生该状态。 */
    SKIPPED
}
