-- 黑盒套件本机前提夹具:V9 GLOBAL ACTIVE 权重 + 演示题库/句子 + smoketest01。
-- 仅在本地空库（迁移已执行但演示数据缺失）时执行；幂等性由 NOT EXISTS/IGNORE 保证。
-- smoketest01 的 bcrypt 哈希对应套件演示口令 Smoke#2026x,仅限 local,禁止复用。
-- 不要与 localdemo 种子混用:两者都写 users id=2 与 id=1 的句子版本行,冲突后本脚本会被 IGNORE 跳过。
INSERT INTO fsrs_parameter_versions
    (owner_type, user_id, algorithm, weights, sample_count, status, optimized_at, created_by, reason)
SELECT 'GLOBAL', NULL, 'FSRS-6',
       '{"schemaVersion": 1, "w": [0.4, 1.2, 2.4, 5.3, 3.2, 0.8, 0.6, 2.0, 1.5, 0.3, 1.0, 2.0, 40.0, 0.6, 3.0, 5.1, 0.9, 0.4], "note": "prototype placeholder; optimizer lands in M2.1"}',
       0, 'ACTIVE', NULL, NULL, 'prototype seed weights'
WHERE NOT EXISTS (SELECT 1 FROM fsrs_parameter_versions WHERE status = 'ACTIVE' AND owner_type = 'GLOBAL');

INSERT IGNORE INTO users
    (id, email, username, password_hash, role, enabled, password_changed,
     timezone, daily_goal, rating_standard, desired_retention, theme, notifications_enabled,
     created_at, updated_at)
VALUES (2, NULL, 'smoketest01',
        '$2a$10$gf5PGdigWE6YagO1qkyt/uwmYySdT.LcomYISeMZVkxMstDDCwNj6',
        'USER', 1, 1, 'Asia/Shanghai', 3, 'TEM8', 0.900, 'paper', 0,
        UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));

INSERT IGNORE INTO sentence_banks
    (id, owner_id, name, description, visibility, status, version, published_at,
     created_by, updated_by, created_at, updated_at)
VALUES (1, NULL, '演示题库', '黑盒套件演示数据', 'PUBLIC', 'PUBLISHED', 1, UTC_TIMESTAMP(6),
        1, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));

INSERT IGNORE INTO sentences
    (id, bank_id, external_key, status, current_version_id, version, fingerprint,
     created_by, updated_by, created_at, updated_at)
VALUES ('01JSEEDBLACKBOX00000000001', 1, 'seed-1', 'PUBLISHED', NULL, 1,
        SHA2('yilian-seed-sentence-1', 256), 1, 1, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6));

INSERT IGNORE INTO sentence_versions
    (id, sentence_id, bank_id, version_no, zh, ref, note, chunks, blank, tags,
     level, content_hash, schema_version, created_by, created_at)
VALUES (1, '01JSEEDBLACKBOX00000000001', 1, 1,
        '他昨晚没有出现在会议上。',
        'He was absent from the meeting last night.',
        '缺席用 be absent from,注意介词搭配。',
        '[{"zh": "他昨晚", "tag": "时间", "note": null, "index": 0, "answers": ["He"]}, {"zh": "没有出现在会议上", "tag": "搭配", "note": null, "index": 1, "answers": ["was absent from the meeting last night"]}]',
        '[1]', '["搭配"]', 'CET-4',
        SHA2('yilian-seed-sentence-version-1', 256), 1, 1, UTC_TIMESTAMP(6));

UPDATE sentences SET current_version_id = 1
WHERE id = '01JSEEDBLACKBOX00000000001' AND current_version_id IS NULL;
