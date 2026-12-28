-- 幂等占位表：以唯一键兜底重复提交，应用层只负责把冲突翻译成友好业务码。
-- 只提供通用幂等能力，不绑定具体业务表；答题提交等写路径可用 attemptId 作为幂等键。
-- 过期记录由 PartitionMaintenanceJob 按 expires_at 分批删除；保留窗口由调用方按业务设置。
CREATE TABLE idempotency_record (
    id              BIGINT       NOT NULL AUTO_INCREMENT,
    -- 业务幂等键（如 attemptId）；唯一约束是幂等的最终判据。
    idempotency_key VARCHAR(191) NOT NULL,
    -- 业务作用域，用于排查、统计与清理。
    scope           VARCHAR(64)  NOT NULL,
    -- 请求参数的 SHA-256 摘要，只存摘要不存原文。
    request_hash    VARCHAR(64)  NOT NULL,
    created_at      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    expires_at      DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_idempotency_record_key (idempotency_key),
    KEY idx_idempotency_record_expires_at (expires_at)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;
