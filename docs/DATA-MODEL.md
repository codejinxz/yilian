# 译练 · 数据模型

| 项 | 内容 |
|---|---|
| 字段单一来源 | 本文件；`docs/API.md`、`server/`、`web/`、`admin/` 的字段定义以本文件为准 |
| 上游 | `AGENTS.md`、`docs/PRD.md`、`docs/NAMING.md`、`sql-profile.md` |
| 下游 | `docs/API.md`、`server/`（JPA 实体、DAO、Flyway 迁移）、`web/`、`admin/` |
| 迁移基线 | Flyway `V1`–`V17`（`server/src/main/resources/db/migration/`） |

> 本文件是字段的唯一来源。`docs/API.md`、`openapi.yaml`、前端类型只能从这里取字段；发现字段不够用，先改本文件，再同步迁移与接口。
>
> 本文件不写可执行 DDL。表结构以「字段 / 类型 / 可空 / 默认值 / 说明」描述，迁移文件按 §12 的清单落地。

---

## 1. 数据模型范围与设计约定

### 1.1 范围

本文件覆盖当前数据库 schema 的全部业务表、基础设施表、JSON 列结构、枚举与 CHECK、索引与分区、保留策略、迁移清单及跨表关系。当前实体清单见 §2；未建表候选与不建表理由见 §2、§5.17、§5.22。

### 1.2 核心设计约定

1. `attempts` 只存一次提交；`attempt_gradings` 存每次判分/复核/改判；两者都 append-only。  
2. 同一 `attemptId` 重复提交返回已有结果；同一 ID 但载荷不同返回 409；游客只落本地。  
3. `sentences` 存题目身份/当前版本指针/银行级修订号；`sentence_versions` 存不可变内容。  
4. 导入采用「预览 → 提交 → 批次查询/回滚」；实体为 `import_batches` / `import_batch_rows`。
5. 复习采用四档评分与 FSRS-6 记忆状态字段；排程按与本地引擎逐值对齐的四分支公式推进，权重版本来自 `fsrs_parameter_versions`，优化器可产出候选权重；UI 显示 `新题 / 学习中 / 已掌握`。
6. 所有时间戳 UTC；到期用 `DATETIME`，不用 `DATE`；日界按用户 IANA 时区计算。  
7. 软删统一 `deleted_at` / `deleted_by`；`enabled` 只表示账号启停，不表示删除。  
8. 迁移不使用 `out-of-order`；测试库可重置，生产库禁止手改历史迁移。  

### 1.3 与 PRD §8 的对应关系

| PRD 表 | 当前模型 | 说明 |
|---|---|---|
| `users` | `users` | 含时区、每日目标、评分标准、期望保留率、停用原因、软删、首次改密、2FA 与匿名化字段 |
| `sentence_banks` | `sentence_banks` | 含生命周期状态、软删、银行级版本游标 |
| `sentences` | `sentences` + `sentence_versions` | 题目身份与不可变内容分离，attempt 绑定具体版本 |
| `attempts` | `attempts` + `attempt_gradings`；`answer` 为 JSON | 提交与判分分离、改判 append-only、填空逐槽结构 |
| `reviews` | `reviews` | FSRS 投影；到期列 `due_at`；含稳定性/难度/评分/参数版本 |
| 扩展表 | `invite_codes`、`import_batches`、`import_batch_rows`、`appeals`、`review_logs`、`fsrs_parameter_versions`、`admin_audit_log`、`error_log`、`app_settings`、`prompt_versions`、`llm_usage`、`llm_provider_keys`、`user_2fa_recovery_codes` | 支撑导入、申诉、复习日志与参数、审计、配置、AI 调用与 2FA |

---

## 2. 实体清单

| 域 | 实体 | 迁移版本 | 说明 |
|---|---|---|---|
| account | `users` | V1 / V5 / V15 / V17 | 账号、设置、启停、软删、2FA 密钥列、匿名化游标 |
| account | `invite_codes` | V5 | 邀请码哈希与前缀；一码一人 |
| account | `user_2fa_recovery_codes` | V15 | 2FA 一次性恢复码投影（BCrypt 哈希；内部表无端点） |
| content | `sentence_banks` | V7 | 题库与版本游标 |
| content | `sentences` | V7 / V11 | 题目身份、当前版本指针与活跃行生成列 |
| content | `sentence_versions` | V7 | 不可变内容快照 |
| content | `import_batches` | V6 | 导入批次 |
| content | `import_batch_rows` | V6 | 导入逐行结果与原因 |
| practice | `attempts` | V8 / V10 | 答题提交（append-only） |
| practice | `attempt_gradings` | V8 | 判分/复核/改判（append-only） |
| practice | `appeals` | V8 | 申诉与不认同记录 |
| practice | `reviews` | V8 / V9 / V10 | 复习卡当前投影（一句一卡） |
| practice | `review_logs` | V8 | 复习排程日志（append-only） |
| practice | `fsrs_parameter_versions` | V8 / V9 | FSRS 权重版本；V9 播种 GLOBAL 原型行 |
| ai | `prompt_versions` | V13 | Prompt 系统提示版本注册表 |
| ai | `llm_usage` | V11 / V16 | LLM 调用用量账本（append-only，内部表无端点） |
| ai | `llm_provider_keys` | V14 | provider 条目密钥投影（AES-256-GCM 密文，内部表无端点） |
| admin | `admin_audit_log` | V5 | 管理员操作审计（月分区） |
| admin | `error_log` | V2 / V5 | 未知异常日志（月分区） |
| system | `app_settings` | V5 | 系统配置键值（JSON） |

基础设施表（属于当前 schema，但不属于业务实体）：

- `spring_session` / `spring_session_ATTRIBUTES`：Spring Session JDBC 的 refresh 会话与属性；V1 建表，V12 将属性表名对齐运行时精确拼写；V10 移除外键后，管理员吊销会话时在同一事务内显式删除属性行，孤儿属性行由 `PartitionMaintenanceJob` 清理。
- `idempotency_record`：通用幂等兜底表，`MyBatisIdempotencyService` 依赖。列集 `owner_id VARCHAR(64)` / `scope VARCHAR(64)` / `idempotency_key VARCHAR(191)` / `request_hash VARCHAR(64)` / `created_at` / `expires_at`，唯一键 `(owner_id, scope, idempotency_key)`（V4 建表、V5 增加 owner 归属并重做唯一键），普通索引 `(expires_at)`。attempts 的幂等以自身主键为准，不经此表（§9）。
- `flyway_schema_history`：Flyway 自动维护。

未建表候选（当前无迁移、无实体）：

| 候选 | 状态 | 说明 |
|---|---|---|
| `user_daily_stats` | 未建表 | 统计直接由 `attempts` 派生；候选字段形状见 §5.17 |
| `llm_providers` / `llm_models` / `prompt_templates` | 未建表 | 当前 provider 目录存 `app_settings`（`llm.providers` / `llm.active`），系统提示面使用 `prompt_versions`；候选形状见 §5.22 |

**明确不建**：

| 候选 | 结论 | 理由 |
|---|---|---|
| `auth_sessions` | 不建 | refresh 使用 Spring Session JDBC，不重复建会话表 |
| `user_settings` | 不建 | 设置字段少，直接放 `users` |
| `practice_sessions` | 不建 | 题数/正确率/连续天数由 attempts + 用户时区派生 |
| `sentence_answer_variants` | 不建 | 已接受申诉作为 `appeals` overlay 参与判分，不物理改题目 |
| `content_changes` | 不建 | 用 `sentences.version` 银行级游标 + `sentence_versions` 快照 |
| `question_stats` | 暂不建 | 坏题探测需要真实数据后再加 |
| `fsrs_optimization_runs` | 不建 | 优化结果写 `fsrs_parameter_versions`，失败进 `error_log` |

---

## 3. 关系图

```mermaid
erDiagram
    USERS ||--o{ INVITE_CODES : creates
    USERS ||--o{ USER_2FA_RECOVERY_CODES : owns
    USERS ||--o{ SENTENCE_BANKS : owns
    USERS ||--o{ IMPORT_BATCHES : creates
    USERS ||--o{ ATTEMPTS : submits
    USERS ||--o{ APPEALS : raises
    USERS ||--o{ REVIEWS : owns
    USERS ||--o{ REVIEW_LOGS : reviews
    USERS ||--o{ FSRS_PARAMETER_VERSIONS : owns
    USERS ||--o{ ADMIN_AUDIT_LOG : acts
    USERS ||--o{ LLM_USAGE : uses

    SENTENCE_BANKS ||--o{ SENTENCES : contains
    SENTENCE_BANKS ||--o{ IMPORT_BATCHES : imports
    SENTENCES ||--o{ SENTENCE_VERSIONS : snapshots
    SENTENCES ||--o{ ATTEMPTS : targets
    SENTENCES ||--o{ REVIEWS : tracks
    SENTENCES ||--o{ REVIEW_LOGS : logs
    SENTENCES ||--o{ LLM_USAGE : relates

    SENTENCE_VERSIONS ||--o{ ATTEMPTS : binds
    SENTENCE_VERSIONS ||--o{ IMPORT_BATCH_ROWS : produces
    IMPORT_BATCHES ||--o{ IMPORT_BATCH_ROWS : rows

    ATTEMPTS ||--o{ ATTEMPT_GRADINGS : graded_by
    ATTEMPTS ||--o{ APPEALS : raises
    ATTEMPTS ||--o{ REVIEW_LOGS : triggers
    REVIEWS ||--o{ REVIEW_LOGS : logs
    FSRS_PARAMETER_VERSIONS ||--o{ REVIEW_LOGS : weights

    PROMPT_VERSIONS ||--o{ ATTEMPT_GRADINGS : prompts
    PROMPT_VERSIONS ||--o{ APPEALS : prompts
```

关系图中的连线表达逻辑引用（V10 起全部物理外键已移除，见 §4.5），不是数据库外键约束。`APP_SETTINGS`、`ERROR_LOG`、`LLM_PROVIDER_KEYS`、`IDEMPOTENCY_RECORD`、`SPRING_SESSION*` 等为独立表或基础设施表。

---

## 4. 通用约定

### 4.1 命名与类型

- 表名、列名用 `snake_case`；表名用复数（`error_log` 等沿用既有命名）。
- 主键：业务内部 ID 用 `BIGINT AUTO_INCREMENT`；客户端提交的 attempt 用 `CHAR(36)` UUID；句子用 `CHAR(26)` ULID。
- 对外 JSON 中所有 `BIGINT` ID 一律序列化为字符串，避免 JS 精度问题；`attemptId` 保持 UUID 字符串。
- 字符串统一 `utf8mb4` / `utf8mb4_0900_ai_ci`。
- 布尔用 `BOOLEAN`（MySQL `TINYINT(1)`）。
- 金额用 `DECIMAL(12,6)`；比例用 `DECIMAL(4,3)`。
- 时间用 `DATETIME(6)`，按 UTC 写入；禁止 `TIMESTAMP`（会受服务器/会话时区影响）。

### 4.2 审计字段

| 字段 | 规则 |
|---|---|
| `created_at` | 业务表通常都有；append-only/审计/日志表必有；`llm_provider_keys` 仅保留 `updated_at`；UTC |
| `updated_at` | 可变表才有；append-only 表没有 |
| `created_by` / `updated_by` | 管理端写入或需要追溯的表才有；存 `users.id` |
| `deleted_at` / `deleted_by` | 可软删表才有；`NULL` 表示未删 |
| `enabled` | 只用于账号/邀请码的启停，不等于删除 |
| `status` | 状态枚举字段；内容回收站 = `RECYCLED` + `deleted_at` 非空 |

### 4.3 只增不改

以下表只允许 INSERT，应用层禁止 UPDATE/DELETE；其中带触发器的表在迁移中加 `BEFORE UPDATE` / `BEFORE DELETE` 触发器（`SIGNAL SQLSTATE '45000'`）：

- `sentence_versions`（触发器禁止 UPDATE/DELETE）
- `attempts`（触发器禁止 UPDATE/DELETE）
- `attempt_gradings`（触发器禁止 UPDATE/DELETE）
- `review_logs`（触发器禁止 UPDATE/DELETE）
- `admin_audit_log`（仅 INSERT；保留期通过月分区 DROP 清理，不按行 DELETE/UPDATE）
- `error_log`（同上）
- `llm_usage`（append-only 用量账本，仅 INSERT）

`reviews`、`appeals`、`import_batches`、`import_batch_rows`、`users`、`sentences`、`sentence_banks`、`fsrs_parameter_versions`（仅 status 流转）、`prompt_versions`（label 流转；行内容 name/version/content 不改写）、`llm_provider_keys`（密钥投影：录入即加密 upsert 覆盖密文、目录删除即删行，变更经管理端 `@OperationLog` 审计留痕）是可变投影/状态表，允许受控 UPDATE/DELETE；其余变更必须写 `admin_audit_log` 或 `review_logs`。

### 4.4 时区与日界

- 所有 `DATETIME` 存 UTC。
- `users.timezone` 存 IANA 时区（如 `Asia/Shanghai`）。
- “今天到期/今日已练”按 `LocalDate.now(ZoneId.of(users.timezone))` 计算本地日界，再转成 UTC 区间查询。
- `reviews.due_at` 用 `DATETIME(6)` UTC，不用 `DATE`。原因：跨时区/夏令时下 DATE 无法表达“下一次到期瞬间”，且 PRD 的“今日”是用户本地概念。
- 候选表 `user_daily_stats.stat_date` 是唯一拟使用 `DATE` 的业务列，表示用户本地日期并快照 `timezone`；当前 schema 不含该表。

### 4.5 逻辑外键约定

> **V10 起物理外键全部移除**（`V10__drop_fks_index_tuning.sql`）：下表是**逻辑外键清单**——关系由应用层在写路径校验存在性与归属，普通索引支撑查询；唯一约束（uk_*）、CHECK 约束、触发器、分区全部保留，幂等与去重语义由唯一索引兜底。InnoDB 删 FK 后原支撑索引保留为普通索引，查询计划不受影响。

| 子表.列 | 父表.列 | 原约束 | 说明 |
|---|---|---|---|
| `sentence_banks.owner_id` | `users.id` | RESTRICT | NULL = 官方；当前无运行时建库入口，加写入口时必须校验 owner 存在 |
| `sentences.bank_id` | `sentence_banks.id` | RESTRICT | 题目不脱离题库；`importSentences` 校验 bank 存在且未删、可导入 |
| `sentences.current_version_id` | `sentence_versions.id` | RESTRICT | 插入时先 NULL，同事务回填到刚落库的版本（构造性保证） |
| `sentence_versions.sentence_id` | `sentences.id` | RESTRICT | 快照永不删；引用同事务刚建的题目（构造性保证） |
| `sentence_versions.bank_id` | `sentence_banks.id` | RESTRICT | 冗余校验，复用 bank 校验 |
| `sentence_versions.import_batch_id` | `import_batches.id` | RESTRICT | 批次不硬删；传入已加载的批次实体 id |
| `import_batches.bank_id` | `sentence_banks.id` | RESTRICT | 导入目标；`isImportableBank` 校验 |
| `import_batches.created_by` | `users.id` | RESTRICT | 另存 `created_by_name` 快照；来自 JWT 认证主体 |
| `import_batch_rows.batch_id` | `import_batches.id` | RESTRICT | 批次不硬删；与批次同事务同 id（构造性保证） |
| `import_batch_rows.sentence_id` | `sentences.id` | RESTRICT | 成功后关联；写 importSentences 返回值（构造性保证） |
| `import_batch_rows.sentence_version_id` | `sentence_versions.id` | RESTRICT | 成功后关联；同上 |
| `attempts.user_id` | `users.id` | RESTRICT | 游客不落库；来自认证主体 |
| `attempts.sentence_id` | `sentences.id` | RESTRICT | 题目标识；`requirePracticeableSentence` 校验 |
| `attempts.sentence_version_id` | `sentence_versions.id` | RESTRICT | 内容快照；与当前版本一致性比对 |
| `attempts.retry_of_id` | `attempts.id` | RESTRICT | 自关联；`validateRetryChain` 校验同用户同题同模式 |
| `attempt_gradings.attempt_id` | `attempts.id` | RESTRICT | 判分不脱离提交；引用同事务刚落的提交（构造性保证） |
| `appeals.attempt_id` | `attempts.id` | RESTRICT | 申诉不脱离提交；findById + 归属校验 |
| `appeals.user_id` | `users.id` | RESTRICT | 申诉人；来自认证主体 |
| `appeals.sentence_id` | `sentences.id` | RESTRICT | overlay 查询；取自已落库提交的合法引用 |
| `reviews.user_id` | `users.id` | RESTRICT | 用户卡；来自认证主体 |
| `reviews.sentence_id` | `sentences.id` | RESTRICT | 题目卡；同 attempt.sentence_id 校验 |
| `review_logs.review_id` | `reviews.id` | RESTRICT | 复习日志；引用已加载/刚建的卡（构造性保证） |
| `review_logs.user_id` | `users.id` | RESTRICT | 用户；来自认证主体 |
| `review_logs.sentence_id` | `sentences.id` | RESTRICT | 题目；同 attempt.sentence_id |
| `review_logs.attempt_id` | `attempts.id` | RESTRICT | 触发提交；构造性保证 |
| `review_logs.weights_version_id` | `fsrs_parameter_versions.id` | RESTRICT | 参数版本；`findActiveGlobalId` 存在性校验 |
| `fsrs_parameter_versions.user_id` | `users.id` | RESTRICT | 仅 USER owner；当前只有 GLOBAL 行（原型种子与优化器候选），无 USER 行写入口 |
| `admin_audit_log.actor_id` | `users.id` | （无物理外键，分区表） | 保留 `actor_name` 快照 |
| `error_log.user_id` | `users.id` | （无物理外键，分区表） | 保留 `operator` 快照 |
| `user_2fa_recovery_codes.user_id` | `users.id` | （无物理外键） | 逻辑引用；应用层同事务清理 |
| `reviews.last_attempt_id` | `attempts.id` | （无物理外键） | 最近触发排程的提交；应用层写入 |
| `reviews.last_weights_version_id` | `fsrs_parameter_versions.id` | （无物理外键） | 最近使用的权重版本；应用层写入 |
| `attempt_gradings.prompt_version_id` | `prompt_versions.id` | （无物理外键） | 产生判分行的 Prompt 版本；缺行时 NULL 降级 |
| `appeals.prompt_version_id` | `prompt_versions.id` | （无物理外键） | 产生初裁的 Prompt 版本 |
| `llm_usage.user_id` | `users.id` | （无物理外键，V11） | 逻辑引用；系统级调用为 NULL |
| `llm_usage.sentence_id` | `sentences.id` | （无物理外键，V11） | 逻辑引用；与题目无关的调用为 NULL |
| `llm_provider_keys.provider_id` | `app_settings.value`（`llm.providers` 条目 id） | （无物理外键，V14） | 逻辑引用 provider 目录条目；目录删除同事务删行 |
| `spring_session_ATTRIBUTES.SESSION_PRIMARY_ID` | `spring_session.PRIMARY_ID` | （V10 移除外键） | 孤儿属性由 `PartitionMaintenanceJob` 清理 |

**禁止**：硬删任何父表行制造孤儿引用；答题链路（`attempts`/`attempt_gradings`/`review_logs`/`reviews`）永远不允许 `ON DELETE CASCADE` 语义（含应用层联删）。

---

## 5. 表结构

> 可空列用 `NULL` 标注；未标 `NULL` 的均为 `NOT NULL`。默认值只写业务默认，不写数据库引擎默认（迁移中再落 `DEFAULT`）。

### 5.1 `users`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `email` | VARCHAR(255) | 是 | NULL | 登录/通知；唯一；删号 30 天后匿名化 |
| `username` | VARCHAR(64) | 否 | — | 唯一登录名/展示名 |
| `password_hash` | VARCHAR(255) | 否 | — | BCrypt 现在；兼容 Argon2id 长度 |
| `role` | VARCHAR(16) | 否 | `USER` | `USER` / `ADMIN` |
| `enabled` | BOOLEAN | 否 | `TRUE` | 账号启停；停用立即吊销 refresh 会话 |
| `password_changed` | BOOLEAN | 否 | `FALSE` | 首次登录是否已改密 |
| `password_updated_at` | DATETIME(6) | 是 | NULL | 最近改密时间 |
| `timezone` | VARCHAR(64) | 否 | `Asia/Shanghai` | IANA 时区 |
| `daily_goal` | SMALLINT | 否 | `3` | 1 / 3 / 5 |
| `rating_standard` | VARCHAR(16) | 否 | `TEM8` | `TEM8` / `CATTI` / `IELTS` |
| `desired_retention` | DECIMAL(4,3) | 否 | `0.900` | FSRS 期望保留率，0.800–0.970 |
| `theme` | VARCHAR(8) | 否 | `paper` | `paper` / `night`；前端也可本地覆盖 |
| `notifications_enabled` | BOOLEAN | 否 | `FALSE` | 通知默认关闭 |
| `totp_secret_cipher` | VARCHAR(512) | 是 | NULL | TOTP 密钥密文：SecretCipher AES-256-GCM（主密钥 `YILIAN_SECRET_MASTER_KEY`），列上无明文；未 setup 为 NULL |
| `totp_enabled` | BOOLEAN | 否 | `FALSE` | 登录第二步开关：activate 后 TRUE，disable/reset-2fa 清回 FALSE |
| `totp_enrolled_at` | DATETIME(6) | 是 | NULL | 2FA 启用时刻（UTC）；未启用 NULL |
| `last_login_at` | DATETIME(6) | 是 | NULL | 最近登录成功 |
| `disabled_reason` | VARCHAR(255) | 是 | NULL | 停用原因，管理员必填 |
| `disabled_at` | DATETIME(6) | 是 | NULL | 停用时间 |
| `deleted_at` | DATETIME(6) | 是 | NULL | 软删；30 天后匿名化 |
| `deleted_by` | BIGINT | 是 | NULL | 操作者（管理员删除=管理员 id；自助删除=本人 id） |
| `anonymized_at` | DATETIME(6) | 是 | NULL | 匿名化完成时刻（UTC，V17）：冷静期到期由日调度落值，NULL=未匿名化；落值即不可逆终态 |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `updated_at` | DATETIME(6) | 否 | — | UTC |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_users_email (email)`
- 唯一 `uk_users_username (username)`
- 普通 `idx_users_role_enabled (role, enabled)`
- 普通 `idx_users_deleted_at (deleted_at)`

软删：`deleted_at` / `deleted_by`。`enabled=FALSE` 是停用，不是删除。

匿名化口径：删号当下只软删（管理员删除与自助删除同口径）+ 吊销全部会话 + 清 TOTP 注册
（凭据投影不留给已删账号）；**30 天冷静期内数据原样保留**，到期由日调度 `AccountAnonymizationJob`
（§11）逐用户执行不可逆匿名化——`username`→`deleted_user_<id>`（占位保留引用完整性，
`attempts.user_id` 指向的 id 不变）、`email`→NULL、`password_hash`→无效常量（非 BCrypt 格式，
不可登录不可还原）、个人化设置（timezone/daily_goal/rating_standard/desired_retention/theme/
notifications_enabled）回注册默认、TOTP 三列清+恢复码行删、按软删时的用户名吊销会话，
最后落 `anonymized_at`。学习记录（attempts/attempt_gradings/appeals/review_logs）append-only
一律不动（匿名化≠清理）。无自助撤销（删号后登录不可达）。

### 5.2 `invite_codes`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `code_hash` | CHAR(64) | 否 | — | 规范化邀请码的 SHA-256；不存明文 |
| `code_prefix` | VARCHAR(12) | 否 | — | 列表展示前缀，如 `YL-AB12` |
| `max_uses` | SMALLINT | 否 | `1` | 一码一人时固定 1 |
| `used_count` | SMALLINT | 否 | `0` | 已使用次数 |
| `used_by` | BIGINT | 是 | NULL | 使用者；一码一人时唯一 |
| `used_at` | DATETIME(6) | 是 | NULL | 使用时间 |
| `expires_at` | DATETIME(6) | 是 | NULL | 过期时间；空表示不过期 |
| `enabled` | BOOLEAN | 否 | `TRUE` | 是否可继续使用 |
| `created_by` | BIGINT | 是 | NULL | 管理员 |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `deleted_at` | DATETIME(6) | 是 | NULL | 软删 |
| `deleted_by` | BIGINT | 是 | NULL | 操作者 |
| `revoked_reason` | VARCHAR(255) | 是 | NULL | 撤销原因 |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_invite_code_hash (code_hash)`
- 唯一 `uk_invite_used_by (used_by)`（一码一人；`max_uses>1` 时另开批次/放开）
- 普通 `idx_invite_expires (expires_at)`

注册：事务内 `SELECT ... FOR UPDATE` 校验 hash、未过期、`used_count < max_uses`；创建用户后回写 `used_by/used_at/used_count`。

### 5.3 `sentence_banks`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `owner_id` | BIGINT | 是 | NULL | NULL = 官方题库 |
| `name` | VARCHAR(128) | 否 | — | 题库名 |
| `description` | VARCHAR(500) | 是 | NULL | 说明 |
| `visibility` | VARCHAR(16) | 否 | `PRIVATE` | `PUBLIC` / `PRIVATE` |
| `status` | VARCHAR(16) | 否 | `DRAFT` | `DRAFT`/`PUBLISHED`/`DISABLED`/`RECYCLED`/`ARCHIVED` |
| `version` | BIGINT | 否 | `0` | 银行级修订号；每次发布/改题/删题/恢复 +1 |
| `published_at` | DATETIME(6) | 是 | NULL | 首次/最近发布 |
| `created_by` | BIGINT | 是 | NULL | 创建者 |
| `updated_by` | BIGINT | 是 | NULL | 最近修改者 |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `updated_at` | DATETIME(6) | 否 | — | UTC |
| `deleted_at` | DATETIME(6) | 是 | NULL | 软删/回收站 |
| `deleted_by` | BIGINT | 是 | NULL | 操作者 |

索引/约束：

- 主键 `(id)`
- 普通 `idx_bank_owner_status (owner_id, status)`
- 普通 `idx_bank_visibility_status (visibility, status)`
- 普通 `idx_bank_updated (updated_at)`

软删：`deleted_at`；回收站同时 `status='RECYCLED'`。官方题库不允许删除，只可停用/归档。

### 5.4 `sentences`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | CHAR(26) | 否 | — | ULID，全局唯一 |
| `bank_id` | BIGINT | 否 | — | 所属题库 |
| `external_key` | VARCHAR(64) | 是 | NULL | 导入源 id（如 `s_0001`）；同题库**活跃行**唯一 |
| `status` | VARCHAR(16) | 否 | `DRAFT` | 同题库生命周期 |
| `current_version_id` | BIGINT | 是 | NULL | 指向 `sentence_versions.id`；插入时先空，同事务回填 |
| `version` | BIGINT | 否 | `0` | 银行级修订号（用于增量 `sinceVersion`） |
| `fingerprint` | CHAR(64) | 否 | — | 归一化 `zh / ref / chunks` 的 SHA-256 |
| `active_fingerprint` | CHAR(64) | 是 | 生成列 | `IF(deleted_at IS NULL, fingerprint, NULL)`；用于未删重复硬拦 |
| `active_external_key` | VARCHAR(64) | 是 | 生成列 | `IF(deleted_at IS NULL, external_key, NULL)`：未删重复硬拦与重导放行 |
| `created_by` | BIGINT | 是 | NULL | 创建者 |
| `updated_by` | BIGINT | 是 | NULL | 最近修改者 |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `updated_at` | DATETIME(6) | 否 | — | UTC |
| `deleted_at` | DATETIME(6) | 是 | NULL | 软删；删除也必须 bump `version` |
| `deleted_by` | BIGINT | 是 | NULL | 操作者 |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_sentence_active_external (bank_id, active_external_key)`：回收行 `active_external_key` 为 NULL 不参与唯一性，
  批次回滚后同文件重导放行；活跃行互斥由本键 + 导入事务 `lockById` 锁承接，并发导入兜底不变
- 唯一 `uk_sentence_bank_active_fingerprint (bank_id, active_fingerprint)`
- 普通 `idx_sentence_bank_version (bank_id, version)`（增量拉取）
- `version` 在导入提交/回滚中「每题递增」：同批次每行获得独立银行修订号，增量分页不丢行。
- 普通 `idx_sentence_bank_status (bank_id, status, deleted_at)`
- 普通 `idx_sentence_current_version (current_version_id)`

软删：`deleted_at`；删除/停用必须 bump `version`，否则增量客户端看不到 tombstone。

### 5.5 `sentence_versions`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `sentence_id` | CHAR(26) | 否 | — | 题目身份 |
| `bank_id` | BIGINT | 否 | — | 冗余，便于按题库查询 |
| `version_no` | INT | 否 | — | 单题内容版本，从 1 递增 |
| `zh` | VARCHAR(255) | 否 | — | 中文原句（4–60 字） |
| `ref` | VARCHAR(512) | 否 | — | 参考译文（8–300 字符） |
| `note` | VARCHAR(1000) | 否 | — | 解析（20–300 字） |
| `chunks` | JSON | 否 | — | 语块数组，见 §6.1 |
| `blank` | JSON | 否 | — | 挖空语块下标数组，见 §6.2 |
| `tags` | JSON | 否 | — | 考点标签数组，见 §6.3 |
| `level` | VARCHAR(32) | 是 | NULL | 专八/CATTI/雅思等 |
| `source` | VARCHAR(128) | 是 | NULL | 来源 |
| `license` | VARCHAR(64) | 是 | NULL | 许可 |
| `content_hash` | CHAR(64) | 否 | — | 内容快照 SHA-256 |
| `schema_version` | SMALLINT | 否 | `1` | `chunks/blank/tags` 的结构版本 |
| `import_batch_id` | CHAR(36) | 是 | NULL | 来源批次 |
| `created_by` | BIGINT | 是 | NULL | 创建者 |
| `created_at` | DATETIME(6) | 否 | — | UTC |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_sentence_version (sentence_id, version_no)`
- 普通 `idx_sentence_version_bank (bank_id, created_at)`
- 普通 `idx_sentence_version_hash (content_hash)`
- 逻辑外键 `fk_sentence_version_sentence (sentence_id) -> sentences(id)`；`fk_sentence_version_batch (import_batch_id) -> import_batches(id)`（应用层校验 + 普通索引支撑，见 §4.5）

不可变：无 `updated_at`/`deleted_at`；触发器禁止 UPDATE/DELETE。修改题目 = 新增 `version_no` + 更新 `sentences.current_version_id`。

### 5.6 `import_batches`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | CHAR(36) | 否 | — | UUID，客户端/服务端生成 |
| `bank_id` | BIGINT | 否 | — | 目标题库 |
| `format` | VARCHAR(8) | 否 | — | `JSON` / `CSV` |
| `original_filename` | VARCHAR(255) | 否 | — | 仅展示，不含客户端路径 |
| `storage_key` | VARCHAR(512) | 否 | — | 原文件对象键 |
| `content_hash` | CHAR(64) | 否 | — | 文件 SHA-256 |
| `size_bytes` | BIGINT | 否 | — | 原始大小，≤ 5MB |
| `status` | VARCHAR(16) | 否 | `PREVIEWING` | 见 §7 |
| `total_rows` | BIGINT | 否 | `0` | 数据行数 |
| `valid_rows` | BIGINT | 否 | `0` | 校验通过 |
| `invalid_rows` | BIGINT | 否 | `0` | 校验失败 |
| `imported_rows` | BIGINT | 否 | `0` | 已入库 |
| `error_summary` | JSON | 是 | NULL | 批次级摘要，见 §6.6 |
| `created_by` | BIGINT | 否 | — | 管理员 id |
| `created_by_name` | VARCHAR(64) | 否 | — | 用户名快照 |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `previewed_at` | DATETIME(6) | 是 | NULL | 预览完成 |
| `committed_at` | DATETIME(6) | 是 | NULL | 提交完成 |
| `rolled_back_at` | DATETIME(6) | 是 | NULL | 回滚完成 |
| `rolled_back_by` | BIGINT | 是 | NULL | 回滚人 |
| `rollback_reason` | VARCHAR(500) | 是 | NULL | 回滚原因 |

索引/约束：

- 主键 `(id)`
- 普通 `idx_import_bank_created (bank_id, created_at)`
- 普通 `idx_import_status (status)`
- 普通 `idx_import_creator (created_by, created_at)`

状态机：`PREVIEWING → PREVIEWED → COMMITTING → COMMITTED`；任一步失败 `FAILED`；已提交可 `ROLLED_BACK`；超过 24 小时未提交 `EXPIRED`。预览阶段不写题目；提交在单事务内写 `sentence_versions` 与 `sentences`，失败整批回滚。

### 5.7 `import_batch_rows`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `batch_id` | CHAR(36) | 否 | — | 批次 |
| `row_no` | INT | 否 | — | 数据行号，从 1 开始 |
| `external_key` | VARCHAR(64) | 是 | NULL | 源 id |
| `raw` | JSON | 否 | — | 原始行；不写日志 |
| `status` | VARCHAR(16) | 否 | `VALID` | `VALID`/`INVALID`/`IMPORTED`/`SKIPPED` |
| `error_codes` | JSON | 是 | NULL | 逐行原因，见 §6.7 |
| `sentence_id` | CHAR(26) | 是 | NULL | 成功后关联 |
| `sentence_version_id` | BIGINT | 是 | NULL | 成功后关联 |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `updated_at` | DATETIME(6) | 否 | — | UTC |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_import_row (batch_id, row_no)`
- 普通 `idx_import_row_status (batch_id, status)`
- 普通 `idx_import_row_sentence (sentence_id)`

回滚：按 `batch_id` 找到 `sentence_id`，把题目置 `RECYCLED` 并 bump `sentences.version`；不硬删题目，不级联删 attempt。

### 5.8 `attempts`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | CHAR(36) | 否 | — | 客户端 UUID，幂等键 |
| `user_id` | BIGINT | 否 | — | 登录用户；游客不落服务端 |
| `device_id` | VARCHAR(64) | 是 | NULL | 离线来源设备，仅诊断 |
| `sentence_id` | CHAR(26) | 否 | — | 题目身份 |
| `sentence_version_id` | BIGINT | 否 | — | 绑定内容快照 |
| `question_version` | INT | 否 | — | 冗余 `version_no`，便于展示 |
| `mode` | VARCHAR(16) | 否 | — | `CLOZE` / `FREE` |
| `kind` | VARCHAR(16) | 否 | — | `FIRST` / `RETRY` / `REVEAL` |
| `retry_of_id` | CHAR(36) | 是 | NULL | 自关联；`RETRY` 必填 |
| `answer` | JSON | 否 | — | 提交载荷，见 §6.4 |
| `answer_hash` | CHAR(64) | 否 | — | 规范化载荷 SHA-256；同 ID 不同载荷检测 |
| `hints_used` | SMALLINT | 否 | `0` | 0–3；影响 FSRS 评分 |
| `duration_ms` | INT | 是 | NULL | 客户端耗时；上限 24h |
| `client_created_at` | DATETIME(6) | 是 | NULL | 离线发生时间；仅展示/排序 |
| `created_at` | DATETIME(6) | 否 | — | 服务端 UTC；统计以此为准 |

索引/约束：

- 主键 `(id)`
- 普通 `idx_attempt_user_created (user_id, created_at)`
- 普通 `idx_attempt_user_sentence (user_id, sentence_id, created_at, mode)`（支持「最新一次提交」索引序）
- 普通 `idx_attempt_version (sentence_version_id)`
- 逻辑外键 `retry_of_id -> attempts(id)`（`validateRetryChain` 应用层校验，见 §4.5）

幂等：`id` 是唯一约束。重复提交时：

1. 同一 `user_id` + 同一 `answer_hash`：返回已有 attempt + 最新 grading，HTTP 200。
2. 同一 `id` 但不同 `user_id` 或不同 `answer_hash`：HTTP 409，错误码 `ATTEMPT_ID_REUSED`。
3. 并发重复：以数据库唯一键为准，捕获冲突后查询已有行。

`score`/`result` **不在 attempts**：见 PRD §8 差异；API 的 `score`/`result` 取最新 `attempt_gradings`。

### 5.9 `attempt_gradings`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `attempt_id` | CHAR(36) | 否 | — | 所属提交 |
| `sequence` | INT | 否 | — | 1=初次；2+=复核/改判 |
| `grader` | VARCHAR(16) | 否 | — | `LOCAL`/`GRAMMAR`/`MODEL`/`HUMAN` |
| `score` | INT | 是 | NULL | 0–100；`REVEAL` 无判分时为 NULL |
| `max_score` | INT | 否 | `100` | 满分 |
| `result` | JSON | 否 | — | 批注明细，见 §6.5 |
| `normalizer_version` | VARCHAR(16) | 否 | — | 归一化算法版本 |
| `rubric_version` | VARCHAR(16) | 是 | NULL | 评分标准版本 |
| `prompt_version_id` | BIGINT | 是 | NULL | 产生本行判分的 `prompt_versions.id`；本地判分为 NULL |
| `model_snapshot` | VARCHAR(128) | 是 | NULL | 产生本行判分的模型快照（`providerId:model`）；本地判分为 NULL，模型复核行必填 |
| `latency_ms` | INT | 是 | NULL | 模型调用耗时毫秒（整体墙钟，含重试）；本地判分为 NULL |
| `created_at` | DATETIME(6) | 否 | — | UTC |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_grading_attempt_sequence (attempt_id, sequence)`
- 普通 `idx_grading_created (created_at)`
- 普通 `idx_grading_grader (grader)`

只增不改；改判 = 新 sequence，不覆盖旧分。模型复核（API.md §6.13）按 `sequence=首判+1` 追加 `grader=MODEL` 行：`model_snapshot`/`latency_ms` 落值、`normalizer_version`/`rubric_version` 沿用首判行、`prompt_version_id` 落 PromptRegistry 的 review 版本 id（`prompt_versions` 注册表缺行时 NULL 降级）；本地判分行为 NULL。复核不改排程与错题——错题池与 `wrongCount` 消费按首判行（`sequence=1`）口径。

### 5.10 `appeals`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `attempt_id` | CHAR(36) | 否 | — | 被申诉提交 |
| `annotation_key` | VARCHAR(64) | 否 | — | 批注稳定键，如 `slot:2` |
| `sentence_id` | CHAR(26) | 否 | — | 冗余，便于 overlay |
| `chunk_index` | INT | 否 | — | 语块下标 |
| `user_id` | BIGINT | 否 | — | 申诉人 |
| `kind` | VARCHAR(16) | 否 | — | `APPEAL`（我觉得也对）/ `DISPUTE`（不认同） |
| `status` | VARCHAR(16) | 否 | `PENDING` | `PENDING`/`ACCEPTED`/`REJECTED`/`WITHDRAWN` |
| `proposed_answer` | VARCHAR(255) | 是 | NULL | 用户认为可接受的答案 |
| `reason` | VARCHAR(500) | 是 | NULL | 理由 |
| `decision` | JSON | 是 | NULL | LLM 初裁 JSON 原文（`{"verdict":"SUPPORT / OPPOSE / UNCERTAIN","reason":...}`）；人工终审保留不覆盖 |
| `decision_reason` | VARCHAR(500) | 是 | NULL | 可展示理由 |
| `decided_by` | VARCHAR(16) | 是 | NULL | `USER`/`LLM`/`ADMIN` |
| `decided_at` | DATETIME(6) | 是 | NULL | 决定时间（初裁或终审落值） |
| `model_snapshot` | VARCHAR(128) | 是 | NULL | 产生初裁的模型快照（`providerId:model`）；无 AI 意见时为 NULL |
| `prompt_version_id` | BIGINT | 是 | NULL | 产生初裁的 `prompt_versions.id`；无 AI 意见时为 NULL |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `updated_at` | DATETIME(6) | 否 | — | UTC |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_appeal_annotation (attempt_id, annotation_key, kind)`
- 普通 `idx_appeal_overlay (sentence_id, status, chunk_index)`
- 普通 `idx_appeal_user_status (user_id, status)`

`DISPUTE` 由用户即时生效（`status='ACCEPTED'`），只影响错题/统计的批注排除，不改题目内容。`APPEAL` 的两级流转：

- **LLM 初裁（提交时同步）**：落 `decision`（JSON 原文 `{"verdict":"SUPPORT|OPPOSE|UNCERTAIN","reason":...}`）、`decision_reason`（AI 理由）、`decided_by='LLM'`、`decided_at`、`model_snapshot`、`prompt_version_id`；**`status` 保持 `PENDING`**。失败/超时/非法输出（重试 1 次）与限流（独立 scene `appeal-adjudication`，5 次/分钟/账号）→ `decision` 落 `{"verdict":"UNAVAILABLE"}` + 占位理由，`decided_by`/`decided_at`/快照/版本保持 NULL（「无 AI 意见」读端按 `decided_by` 判定），不阻塞申诉提交。
- **人工终审（管理端 API.md §8.16）**：仅 `PENDING` 可终审，落 `status`（`ACCEPTED`/`REJECTED`）+ `decision_reason`（终审理由，覆盖语义）+ `decided_by='ADMIN'` + `decided_at`；初裁 `decision` JSON 保留不覆盖。status 流转仅 `PENDING→(ACCEPTED|REJECTED)`，当前无 `WITHDRAWN` 入口。

通过后作为 overlay 参与判分：本句（`sentence_id`）后续服务端判分把 `chunk_index` 槽的 `proposed_answer` 追加为额外可接受答案（与 `chunks[].answers[]` 同 norm-1 归一化口径），**不物理追加 `sentence_versions.chunks[].answers`**；`PENDING`/`REJECTED` 不参与；`DISPUTE` 的 ACCEPTED 是排除语义，不进判分 overlay。决定列的 UPDATE 只允许定向更新决定列（判分/提交数据 append-only 纪律不变）。

### 5.11 `reviews`（FSRS 当前投影）

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `user_id` | BIGINT | 否 | — | 用户 |
| `sentence_id` | CHAR(26) | 否 | — | 题目身份（跨版本） |
| `mode` | VARCHAR(16) | 否 | — | `CLOZE`/`FREE`；**最近一次练习的模式**（一句一卡，换模式练习会改写本列，不是独立排程维度） |
| `state` | VARCHAR(16) | 否 | `NEW` | UI 三档：`NEW`/`LEARNING`/`MASTERED` |
| `fsrs_state` | VARCHAR(16) | 否 | `NEW` | `NEW`/`LEARNING`/`REVIEW`/`RELEARNING` |
| `due_at` | DATETIME(6) | 否 | — | UTC 下次到期 |
| `stability` | DOUBLE | 否 | `0` | FSRS S |
| `difficulty` | DOUBLE | 否 | `0` | FSRS D |
| `reps` | INT | 否 | `0` | 复习次数 |
| `lapses` | INT | 否 | `0` | 遗忘次数 |
| `elapsed_days` | INT | 否 | `0` | 距上次复习天数 |
| `scheduled_days` | INT | 否 | `0` | 上次排出的间隔天数 |
| `last_rating` | SMALLINT | 是 | NULL | 1–4 |
| `last_review_at` | DATETIME(6) | 是 | NULL | 最近复习 |
| `last_attempt_id` | CHAR(36) | 是 | NULL | 最近触发排程的提交 |
| `last_weights_version_id` | BIGINT | 是 | NULL | 最近使用的 FSRS 参数版本 |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `updated_at` | DATETIME(6) | 否 | — | UTC |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_review_card (user_id, sentence_id)`：**一句一卡**；`mode` 保留为「最近练习模式」列，切换模式不产生新卡
- 普通 `idx_review_state_due (user_id, state, due_at)`：due 队列唯一支撑索引

UI 三档与 FSRS 状态的当前写入关系：

- 未入队/已重置：`state=NEW`、`fsrs_state=NEW`
- 学习中：`state=LEARNING`、`fsrs_state=LEARNING`
- 归档：`state=MASTERED`、`fsrs_state=REVIEW`；学习分支间隔达到 `min(7, scheduled_days + 2) >= 5` 时归档
- `RELEARNING` 为枚举保留值，当前排程不写该状态

`MASTERED` 是展示标签，不是 FSRS 内部状态；答错后回到 `LEARNING`，不复用“已掌握”掩盖遗忘。

### 5.12 `review_logs`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `review_id` | BIGINT | 否 | — | 当前卡 |
| `user_id` | BIGINT | 否 | — | 用户 |
| `sentence_id` | CHAR(26) | 否 | — | 题目 |
| `mode` | VARCHAR(16) | 否 | — | 模式 |
| `attempt_id` | CHAR(36) | 是 | NULL | 触发该次排程的提交；RETRY 不写 |
| `rating` | SMALLINT | 否 | — | 1=AGAIN / 2=HARD / 3=GOOD / 4=EASY |
| `state_before` | VARCHAR(16) | 否 | — | FSRS state |
| `state_after` | VARCHAR(16) | 否 | — | FSRS state |
| `due_before` | DATETIME(6) | 是 | NULL | 原到期 |
| `due_after` | DATETIME(6) | 否 | — | 新到期 |
| `stability_before` | DOUBLE | 是 | NULL | 原 S |
| `stability_after` | DOUBLE | 否 | — | 新 S |
| `difficulty_before` | DOUBLE | 是 | NULL | 原 D |
| `difficulty_after` | DOUBLE | 否 | — | 新 D |
| `elapsed_days` | INT | 否 | — | 该次间隔 |
| `scheduled_days` | INT | 否 | — | 新间隔 |
| `review_at` | DATETIME(6) | 否 | — | 复习时间 UTC |
| `duration_ms` | INT | 是 | NULL | 作答耗时 |
| `weights_version_id` | BIGINT | 否 | — | 该次使用的参数版本 |
| `created_at` | DATETIME(6) | 否 | — | UTC |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_review_log_attempt (attempt_id)`（一个提交最多触发一次排程；NULL 允许多行）
- 普通 `idx_review_log_user_time (user_id, review_at)`
- 普通 `idx_review_log_review (review_id, review_at)`
- 普通 `idx_review_log_sentence (sentence_id, mode)`

只增不改；保留期不短于 FSRS 参数优化所需（当前不清理，见 §11）。

### 5.13 `fsrs_parameter_versions`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `owner_type` | VARCHAR(8) | 否 | — | `GLOBAL` / `USER` |
| `user_id` | BIGINT | 是 | NULL | `USER` 时必填 |
| `algorithm` | VARCHAR(16) | 否 | `FSRS-6` | 算法版本 |
| `weights` | JSON | 否 | — | 权重 JSON，双形态见 §6.8（V9 原型种子 18 维对象 / 优化器 21 维数组） |
| `sample_count` | INT | 否 | `0` | 优化样本数 |
| `status` | VARCHAR(16) | 否 | `CANDIDATE` | `CANDIDATE`/`ACTIVE`/`RETIRED` |
| `metrics` | JSON | 是 | NULL | 优化指标，见 §6.9 |
| `optimized_at` | DATETIME(6) | 是 | NULL | 优化完成时间 |
| `created_by` | BIGINT | 是 | NULL | 管理员/任务 |
| `reason` | VARCHAR(255) | 是 | NULL | 生成/启用原因 |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `active_owner_key` | VARCHAR(32) | 是 | 生成列 | `IF(status='ACTIVE', CONCAT(owner_type,':',IFNULL(user_id,0)), NULL)` |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_fsrs_active_owner (active_owner_key)`
- 普通 `idx_fsrs_owner_status (owner_type, user_id, status, created_at)`

规则：

- 每个 owner 最多一个 `ACTIVE`；新版本先 `CANDIDATE`，管理员启用后旧的置 `RETIRED`。
- `weights` 不可变；改参数 = 新行。
- 全局默认权重由 V9 Flyway 种子行提供（GLOBAL 原型占位权重，一次性落库）；已有 ACTIVE 时不覆盖，启动引导保证存在默认行。
- 优化器写入 `CANDIDATE`；没有真实复习数据前不产生候选，不伪造优化结果。优化器读指定用户 `review_logs`，BCE 损失全批 Adam（确定性、无随机种子），产出 21 维候选（§8.5）；样本 <50 拒绝。

### 5.14 `admin_audit_log`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `trace_id` | VARCHAR(64) | 是 | NULL | 链路 id |
| `module` | VARCHAR(32) | 否 | — | `account`/`content`/`practice`/`ai`/`admin`/`analytics`/`system` |
| `actor_id` | BIGINT | 是 | NULL | 真实操作者 id；系统任务为空 |
| `actor_name` | VARCHAR(64) | 否 | — | 用户名快照 |
| `actor_role` | VARCHAR(16) | 是 | NULL | `ADMIN`/`USER`/`SYSTEM` |
| `client_ip` | VARCHAR(45) | 是 | NULL | 客户端 IP |
| `action` | VARCHAR(64) | 否 | — | 稳定英文动作，如 `USER_DISABLE` |
| `target_type` | VARCHAR(32) | 是 | NULL | `USER`/`SENTENCE`/`ATTEMPT`/`IMPORT_BATCH` |
| `target_id` | VARCHAR(64) | 是 | NULL | 对象 id |
| `reason` | VARCHAR(500) | 是 | NULL | 敏感操作必填 |
| `detail` | JSON | 是 | NULL | 脱敏前后值，见 §6.10 |
| `outcome` | VARCHAR(16) | 否 | — | `SUCCESS`/`FAILURE` |
| `duration_ms` | INT | 是 | NULL | 耗时 |
| `request_method` | VARCHAR(16) | 是 | NULL | HTTP 方法 |
| `request_path` | VARCHAR(512) | 是 | NULL | 路径 |
| `created_at` | DATETIME(6) | 否 | — | UTC，分区键 |

索引/约束：

- 主键 `(id, created_at)`（分区表要求分区键在 PK 中）
- 普通 `idx_audit_created (created_at)`
- 普通 `idx_audit_module (module, created_at)`
- 普通 `idx_audit_actor (actor_id, created_at)`
- 普通 `idx_audit_action (action, created_at)`
- 普通 `idx_audit_target (target_type, target_id)`

分区：按 `created_at` 月分区；保留 1 年；到期 `DROP PARTITION`，不做行 DELETE。禁止 UPDATE；应用层只 INSERT。

### 5.15 `error_log`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `trace_id` | VARCHAR(64) | 否 | — | 链路 id |
| `module` | VARCHAR(32) | 否 | — | `account`/`content`/`practice`/`ai`/`admin`/`analytics`/`system` |
| `exception_class` | VARCHAR(255) | 否 | — | 异常类全名 |
| `message` | VARCHAR(2000) | 是 | NULL | 脱敏后的消息 |
| `stack_trace` | MEDIUMTEXT | 是 | NULL | 脱敏后的堆栈 |
| `request_method` | VARCHAR(16) | 是 | NULL | HTTP 方法 |
| `request_path` | VARCHAR(512) | 是 | NULL | 路径 |
| `user_id` | BIGINT | 是 | NULL | 真实用户 id，受控后台可检索 |
| `operator` | VARCHAR(64) | 是 | NULL | 用户名快照 |
| `client_ip` | VARCHAR(45) | 是 | NULL | 客户端 IP |
| `created_at` | DATETIME(6) | 否 | — | UTC，分区键 |

索引/约束：

- 主键 `(id, created_at)`
- 普通 `idx_error_log_created_at (created_at)`
- 普通 `idx_error_module_created (module, created_at)`：模块+时间检索支撑索引
- 普通 `idx_error_log_trace_id (trace_id)`
- 普通 `idx_error_user (user_id, created_at)`

分区：按 `created_at` 月分区；保留 30 天；`DROP PARTITION` 清理，任务可重入。只写未知异常；业务异常/参数校验/404/405/415/越权/CSRF 不写。脱敏只作用于消息/堆栈；`user_id`/`operator` 是受控后台字段，不写入 JSON 日志。

### 5.16 `app_settings`

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `key` | VARCHAR(128) | 否 | — | 配置键 |
| `value` | JSON | 否 | — | 配置值，见 §6.11 |
| `description` | VARCHAR(255) | 是 | NULL | 说明 |
| `version` | INT | 否 | `1` | 乐观版本 |
| `updated_by` | BIGINT | 是 | NULL | 管理员 |
| `updated_at` | DATETIME(6) | 否 | — | UTC |

索引：主键 `(key)`。不放密钥；LLM API Key 只在 `llm_provider_keys.secret_cipher`。

### 5.17 `user_daily_stats`（未建表候选）

当前 schema 不含本表；统计直接查询 `attempts`。以下为若引入日聚合时的候选形状（无迁移/实体，仅供评估）。

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `user_id` | BIGINT | 否 | — | 用户 |
| `stat_date` | DATE | 否 | — | 用户本地日期 |
| `timezone` | VARCHAR(64) | 否 | — | 当时时区快照 |
| `attempts_count` | INT | 否 | `0` | 提交数 |
| `sentences_done` | INT | 否 | `0` | 完成句数 |
| `correct_count` | INT | 否 | `0` | 全对 |
| `wrong_count` | INT | 否 | `0` | 未全对 |
| `revealed_count` | INT | 否 | `0` | 看答案 |
| `study_ms` | BIGINT | 否 | `0` | 作答耗时 |
| `error_tags` | JSON | 是 | NULL | 考点计数 |
| `streak_days` | INT | 否 | `0` | 连续天数 |
| `created_at` | DATETIME(6) | 否 | — | UTC |
| `updated_at` | DATETIME(6) | 否 | — | UTC |

候选主键 `(user_id, stat_date)`；索引 `(stat_date)`。

### 5.18 AI 域表

#### `llm_usage`

append-only 用量账本：每次 LLM 调用的**终态**写一行，只记元数据——问题与回答内容一律不落
（AGENTS §3.6 口径）。无物理外键：`user_id`/`sentence_id` 为逻辑引用，仅建查询索引。
由答疑、模型复核与申诉初裁链路落库：结构化日志 + 落库双写，落库失败只记告警不阻塞主链路。
内部表，不暴露写端点；管理端用量视图为只读聚合端点（API.md §8.17）。

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `user_id` | BIGINT | 是 | NULL | 逻辑引用 `users.id`；系统级调用为 NULL |
| `sentence_id` | CHAR(26) | 是 | NULL | 逻辑引用 `sentences.id`（ULID）；与题目无关的调用为 NULL |
| `scene` | VARCHAR(32) | 否 | — | 调用场景（`tutor-ask` 答疑 / `review` 模型复核 / `appeal` 申诉初裁，与结构化日志 scene 同源） |
| `protocol` | VARCHAR(32) | 是 | NULL | 当次生效协议快照（`anthropic-messages`/`openai-chat`/`openai-responses`） |
| `model` | VARCHAR(128) | 是 | NULL | 当次生效模型名快照（模型可能下线，快照使历史行自解释） |
| `prompt_tokens` | INT | 是 | NULL | 提示词 token；失败未取得为 NULL |
| `completion_tokens` | INT | 是 | NULL | 回复 token；失败未取得为 NULL |
| `duration_ms` | BIGINT | 是 | NULL | 调用耗时（毫秒）；失败路径同样记录 |
| `ok` | BOOLEAN | 否 | — | 是否成功（拿到非空回复）；失败/空回复为 false |
| `estimated_cost_micro_cny` | BIGINT | 是 | NULL | 估算成本（微元，1 CNY=1e6 微元，ROUND_HALF_UP）：按当次模型定价（`app_settings` 键 `llm.budget`）推算，输入/输出分开计价后整体一次取整；**无定价为 NULL=不计入预算**（fail-open，护栏只对已定价模型生效，管理端补价后自下次调用生效，历史行不回填——append-only） |
| `created_at` | DATETIME(6) | 否 | CURRENT_TIMESTAMP(6) | UTC |

索引：`idx_llm_usage_user_created (user_id, created_at)`（按用户聚合）、`idx_llm_usage_sentence (sentence_id)`（按题排障）、`idx_llm_usage_created (created_at)`（时段报表/清扫）。
保留策略：当前未设自动清理；append-only，`idx_llm_usage_created` 支撑时段报表与后续清扫扫描。

> 预算护栏消费口径（PRD §17）：月度判定 = UTC 自然月 `created_at >= 月初` 的
> `SUM(estimated_cost_micro_cny)`（整数域比较，杜绝浮点求和误差）对比月度预算（元→微元），
> 三态 OK/WARN(≥80%)/EXCEEDED(≥100%)；管理端用量视图见 API.md §8.17。列语义是**估算值**
> （定价 × token 推算），非厂商账单——列名以 `estimated_` 前缀如实表达。

本表只记元数据，无 `prompt_version_id` 列；候选模型目录/模板表见 §5.22，不回改本表已有行。

### 5.19 `prompt_versions`

Prompt 版本注册表：三条 LLM 链路的系统提示登记为版本快照，判分与申诉判定经
`prompt_version_id` 可追溯到产生它的提示词版本。行内容（`name`/`version`/`content`）一经
登记不改写（原地改写等于伪造历史快照）；新版本追加更高 `version`，启用态由 `label` 流转
表达。运行时经 `PromptRegistry` 按 `name` 取 `label='ACTIVE'` 版本（L1 Caffeine 缓存，
写后失效；缺行时调用方回退同文代码常量，主链路降级不中断）。内容是版本快照非密钥，
无敏感数据。

**写路径（API.md §8.18）**：应用内写入口为管理端三端点——登记（版本号服务端分配
「现存最大 +1」、`label=CANDIDATE`，INSERT 只增不改；并发登记撞 `uk_prompt_name_version`
按 40900 收敛）、激活（同事务「旧 ACTIVE 降 CANDIDATE → 新行置 ACTIVE →
`PromptRegistry.evictAll()` 即时换轨」；对已 ACTIVE 行重复激活幂等返回；历史版本可再激活=
回滚语义）与分页检索。label 流转只经定向 UPDATE（SET 面仅 `label` 一列，行内容三列在 SQL
面不可达），无 DELETE 端点（历史快照不删）；写操作经 `@OperationLog` 审计
（PROMPT_REGISTER/PROMPT_ACTIVATE）。

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `name` | VARCHAR(64) | 否 | — | 场景名：`ask`（答疑）/ `review`（模型复核）/ `appeal`（申诉初裁） |
| `version` | INT | 否 | — | 同 name 内递增，1 起始 |
| `content` | TEXT | 否 | — | 系统提示全文（版本快照） |
| `label` | VARCHAR(16) | 否 | — | `ACTIVE`（当前取用）/ `CANDIDATE`（候选待启用） |
| `created_at` | DATETIME(6) | 否 | CURRENT_TIMESTAMP(6) | UTC |

索引/约束：

- 主键 `(id)`
- 唯一 `uk_prompt_name_version (name, version)`
- CHECK `chk_prompt_label (label IN ('ACTIVE','CANDIDATE'))`

种子（V13，`INSERT ... SELECT ... WHERE NOT EXISTS` 幂等）：ask/review/appeal 各一条
`version=1`、`label='ACTIVE'`，内容与代码兜底常量逐字同文。消费：`attempt_gradings`
（MODEL 行）与 `appeals`（初裁行）的 `prompt_version_id` 指向本表；`llm_usage` 无
`prompt_version_id` 列（保持元数据最小口径，不扩列）。

**输出契约双执行点（种子不动）**：复核/初裁的输出契约执行点在
`ModelReviewPromptBuilder`/`AppealAdjudicationPromptBuilder` 的用户消息末尾指令块
（builder 代码侧静态文本）——网关可能不生效 top-level `system` 字段，只写在系统提示里的
契约模型收不到（回复自由文本、解析必败），契约必须经用户消息 wire 级可达。系统提示语义
未变，故 V13 种子不追加行、无迁移：输出契约的执行点在代码侧用户消息、`prompt_versions`
只覆盖系统提示面。治理面如需覆盖指令块，登记新版本时把双执行点声明写进新系统提示内容
即可，历史行不改写。ask 链路自由文本无契约，不涉及。

### 5.20 `llm_provider_keys`

provider 条目密钥投影表：API Key 经 `ProviderKeyCrypto` 以 **AES-256-GCM**（随机 12 字节 IV
每次加密、128 位 auth tag）加密落本表，主密钥只走环境变量 `YILIAN_SECRET_MASTER_KEY`
（prod 缺失启动失败 fail-fast；local 允许 application-local.yml 的 `local-dev-only` 开发值，
禁复用；解析口径 hex/base64/原始口令 SHA-256 派生，见 ProviderKeyCrypto 类注释）。
解析优先级：**本表密文解密 > `YILIAN_LLM_KEY_<大写ID>` env > legacy 三件套**；解密失败
（主密钥被换/密文被篡改）按「该条目密钥不存在」回退 env，不阻塞目录读（fail-safe）。
本表是密钥投影表（与 prompt_versions 的 append-only 不同）：录入即 upsert 覆盖旧密文、
目录条目删除即同事务删行（零物理外键下的一致性由应用层保证，审计经 `@OperationLog`
留痕）；`updated_at` 每次变更留痕。明文只在加密前内存短暂存在，不落任何表/日志/审计/响应；
`key_last4` 仅尾 4 位辨识用，不算明文泄露；密钥不进缓存（AGENTS §3.8）。
内部表，无端点；目录条目密钥经 API.md §8.15 五端点读写。

**固定 id `tutor`**：答疑 LLM 自身的密钥行，复用本表与加密基建、不新建表——它不属于任何
目录条目，目录增删/激活切换不触碰本行；只在 legacy 形态（目录空）的 tutor 覆盖轨生效，
密钥链为 **本行密文解密 > `YILIAN_LLM_API_KEY` env > 空**（API.md §8.14）。写入经
`PUT /api/admin/llm/config`（apiKey 非空白=加密 upsert，clearKey=true=删行），与覆盖写
（`app_settings` 键 `llm.tutor`）同事务；行数上限 = 目录条目数 + 1（含 `tutor` 行）。

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `provider_id` | VARCHAR(64) | 否 | — | 主键；逻辑引用 provider 目录条目 id（目录存 app_settings JSON，无法建物理外键），同形态约束 `[a-z0-9-]+` |
| `secret_cipher` | TEXT | 否 | — | AES-256-GCM 密文：`Base64(12 字节随机 IV ‖ 密文含 128 位 auth tag)`；列上无明文 |
| `key_last4` | VARCHAR(4) | 是 | NULL | 录入时留痕的尾 4 位辨识号；env 态/未配置无行 |
| `updated_at` | DATETIME(6) | 否 | — | 最近一次写入时间（UTC）；upsert 与目录删除同事务变更 |

索引/约束：

- 主键 `(provider_id)`——一目录条目至多一把入库密钥；无其余索引（按主键查唯一路径）。
- 零物理外键；`provider_id` 逻辑引用目录条目 id，随目录删除同事务删行。

消费：`LlmProviderKeys`（解析链与入库存取）→ `LlmClientRegistry`（激活条目装配，缓存指纹
含本表状态）→ `AdminLlmProviderController`（API.md §8.15 写-only apiKey / keyLast4 投影）。

### 5.21 `user_2fa_recovery_codes`

两步验证一次性恢复码投影表：activate 时生成 10 个 8 位数字（首位非零）明文只随 API.md §4.10 activate
响应返回一次，库内只存 BCrypt 哈希；使用即落 `used_at`（append-only 语义：不删行、不重置，
登录第二步按 user_id 取未用行逐条 BCrypt 比对，命中即标记并随响应回显剩余数）。**恢复码是凭据投影
而非答题/审计历史**：disable / reset-2fa 清 enrollment 时由服务层在同一事务内删行——残留旧码在重新
注册后仍可登录，删除是安全要求。零物理外键，`user_id` 逻辑引用 `users.id`，级联清理由
应用层保证。密钥本体在 `users.totp_secret_cipher`（AES-256-GCM 密文），本表与主密钥纪律同 §5.20。
内部表，无端点；经 API.md §4.10 自助端点与 API.md §8.2d 管理端重置读写。

| 字段 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | BIGINT | 否 | AUTO | 主键 |
| `user_id` | BIGINT | 否 | — | 逻辑引用 `users.id`（零物理外键，应用层同事务清理） |
| `code_hash` | VARCHAR(255) | 否 | — | 恢复码 BCrypt 哈希；明文只在 activate 响应出现一次 |
| `used_at` | DATETIME(6) | 是 | NULL | 使用时刻（UTC）；NULL=未使用，落值后永不复活 |
| `created_at` | DATETIME(6) | 否 | CURRENT_TIMESTAMP(6) | 生成时刻（UTC） |

索引/约束：

- 主键 `(id)`
- 普通 `idx_2fa_recovery_user (user_id)`——登录第二步与清行的唯一访问路径。

### 5.22 未建表候选（模型目录与模板）

以下表当前无迁移、无实体，仅保留候选形状供评估；当前 provider 目录存 `app_settings`
（`llm.providers` / `llm.active`），系统提示面使用 `prompt_versions`（§5.19）。

#### `llm_providers`

`id BIGINT PK`、`name VARCHAR(64)`、`kind VARCHAR(32)`（`openai-compatible`/`local`）、`base_url VARCHAR(512)`、`api_key_cipher VARBINARY(2048)`（AES-GCM，主密钥来自环境变量）、`temperature DECIMAL(3,2)`、`max_tokens INT`、`timeout_ms INT`、`enabled BOOLEAN`、`priority INT`、`created_by/updated_by BIGINT`、`created_at/updated_at DATETIME(6)`。

#### `llm_models`

`id BIGINT PK`、`provider_id BIGINT`、`model_name VARCHAR(128)`、`display_name VARCHAR(128)`、`context_window INT`、`input_price_per_1k DECIMAL(12,6)`、`output_price_per_1k DECIMAL(12,6)`、`status VARCHAR(16)`（`ONLINE`/`OFFLINE`）、`online_at/offline_at DATETIME(6)`、`snapshot_key VARCHAR(128)`。

#### `prompt_templates`

`id BIGINT PK`、`code VARCHAR(64) UNIQUE`、`name VARCHAR(128)`、`task_type VARCHAR(32)`（`grade`/`appeal`/`generate`）、`description VARCHAR(500)`、`created_at/updated_at DATETIME(6)`。

#### `prompt_versions`

当前最小注册表已按 §5.19 建表（`name`/`version` 直挂、`label` 启用态）；`prompt_templates`/`variables`/`status` 四态模板体系仅在评估中，若引入则在本表加列或另建映射，不回改已有行。

---

## 6. JSON 列结构

所有 JSON 列都带结构版本：`sentence_versions` 用行上的 `schema_version`；其余 JSON 在对象内放 `"schemaVersion"`。解析器必须按版本分支，禁止“看到字段就猜”。

### 6.1 `sentence_versions.chunks`

```json
[
  {
    "index": 0,
    "zh": "他",
    "answers": ["He"],
    "tag": "代词",
    "note": null
  },
  {
    "index": 1,
    "zh": "越来越",
    "answers": ["more and more", "increasingly"],
    "tag": "副词结构",
    "note": "more and more 更口语，increasingly 更书面"
  },
  {
    "index": 2,
    "zh": "重视",
    "answers": ["pay attention to", "attach importance to"],
    "tag": "搭配",
    "note": "attach importance to 更正式"
  }
]
```

字段语义：

- `index`：0 基、稳定、不可变；判分/申诉都用它定位。
- `zh`：语块中文，非空。
- `answers`：可接受译法，至少 1 个；`answers[0]` 是规范答案，用于 `blank` 拼接校验和词数提示。
- `tag`：考点标签；可空，空时用 `tags[0]`，再空用 `未分类`。
- `note`：该语块解析，可空；句子级 `note` 必填。

结构版本：跟随 `sentence_versions.schema_version`；v1 即上述结构。变更字段必须升版本并写迁移/兼容解析。

### 6.2 `sentence_versions.blank`

```json
[1, 2]
```

- 0 基下标数组；每个元素必须存在于 `chunks`；至少 1 个；建议 1–3 个。
- 顺序即题面编号顺序。
- 结构版本同 `sentence_versions.schema_version`。

### 6.3 `sentence_versions.tags`

```json
["副词结构", "搭配"]
```

- 1–5 个字符串；用于统计与“按考点续练”。
- 结构版本同 `sentence_versions.schema_version`。
- 不建全文索引；按 tag 筛选后续用独立统计/物化，不在 V1 加 JSON 索引。

### 6.4 `attempts.answer`

填空：

```json
{
  "schemaVersion": 1,
  "mode": "CLOZE",
  "slots": [
    { "chunkIndex": 1, "value": "more and more" },
    { "chunkIndex": 2, "value": "pay attentions to" }
  ]
}
```

整句：

```json
{
  "schemaVersion": 1,
  "mode": "FREE",
  "text": "He is paying more and more attention to this."
}
```

看答案：

```json
{
  "schemaVersion": 1,
  "mode": "CLOZE",
  "revealed": true,
  "slots": []
}
```

- `schemaVersion` 必填；当前 1。
- `mode` 必须与 `attempts.mode` 一致。
- `CLOZE`：`slots` 覆盖所有 `blank` 下标；允许空串（未填）。
- `FREE`：`text` 原文；不写日志。
- `REVEAL`：`attempts.kind=REVEAL`，`slots` 为空。
- `answer_hash` 对上述对象做规范化 JSON（键排序、去空白）后 SHA-256。

### 6.5 `attempt_gradings.result`

```json
{
  "schemaVersion": 1,
  "score": 80,
  "maxScore": 100,
  "hitCount": 8,
  "totalCount": 10,
  "annotations": [
    {
      "key": "slot:1",
      "chunkIndex": 1,
      "tag": "副词结构",
      "expected": ["more and more", "increasingly"],
      "received": "more and more",
      "correct": true,
      "message": null,
      "minimalFix": null
    },
    {
      "key": "slot:2",
      "chunkIndex": 2,
      "tag": "搭配",
      "expected": ["pay attention to", "attach importance to"],
      "received": "pay attentions to",
      "correct": false,
      "message": "搭配错误",
      "minimalFix": "pay attention to"
    }
  ],
  "summary": "还差 1 处"
}
```

字段语义：

- `key`：`slot:{chunkIndex}`；同一 attempt 内稳定；申诉/不认同用它。
- `tag`：必填（来自 chunk 或句子 tags，兜底 `未分类`）。
- `expected`：可接受答案数组；`received`：用户输入。
- `correct`：该语块是否整块命中。
- `message`/`minimalFix`：可展示批注与最小修改；不写完整译文。
- `summary`：一句话首败提示。
- 版本列 `normalizer_version`/`rubric_version` 在 `attempt_gradings` 行上，不放进 JSON；JSON 的 `schemaVersion` 只描述结构。

### 6.6 `import_batches.error_summary`

```json
{
  "schemaVersion": 1,
  "code": "ROW_VALIDATION_FAILED",
  "message": "3 行未通过校验",
  "sampleRows": [3, 7, 9]
}
```

- 只放批次级摘要；逐行原因在 `import_batch_rows.error_codes`。
- 不写完整译文/密码/token。

### 6.7 `import_batch_rows.error_codes`

```json
[
  {
    "code": "CHUNK_REF_MISMATCH",
    "field": "chunks",
    "message": "chunks[].answers[0] 按序拼接与 ref 不一致"
  },
  {
    "code": "NOTE_TOO_SHORT",
    "field": "note",
    "message": "解析至少 20 字"
  }
]
```

- `code` 是稳定英文枚举；`field` 可空；`message` 中文可展示。
- 逐行原因为空表示通过。

### 6.8 `fsrs_parameter_versions.weights`

优化器候选（21 维纯数组，FSRS-6 官方默认权重顺序，与 java-fsrs 1.0.0 `Scheduler.DEFAULT_PARAMETERS` 一致）：

```json
[0.2172, 1.1771, 3.2602, 16.1507, 7.0114, 0.57, 2.0966, 0.0069,
 1.5261, 0.112, 1.0178, 1.849, 0.1133, 0.3127, 2.2934, 0.2191,
 3.0004, 0.7536, 0.3332, 0.1437, 0.2]
```

V9 原型种子（18 维对象形，启动排程解码为五个常数）：

```json
{
  "schemaVersion": 1,
  "w": [0.4, 1.2, 2.4, 5.3, 3.2, 0.8, 0.6, 2.0, 1.5, 0.3, 1.0, 2.0, 40.0, 0.6, 3.0, 5.1, 0.9, 0.4],
  "note": "prototype placeholder; …"
}
```

- 优化器行长度必须为 21；V9 原型种子行按对象取 `w`，排程解码使用 `w[2]`（失败稳定度）、`w[3]`（失败难度）、`w[4]`（学习稳定度）、`w[15]`（学习难度）、`w[12]`（归档稳定度）。
- 只允许追加新版本，不改旧行；`FsrsScheduleParams` 是权重 JSON 的唯一解码点，`java-fsrs` 的 `Scheduler.parameters(double[])` 接受 21 维数组。
- 参数版本与 `algorithm` 绑定；换算法必须新版本。

### 6.9 `fsrs_parameter_versions.metrics`

```json
{
  "schemaVersion": 1,
  "sampleCount": 1200,
  "lossEvents": 1050,
  "logLoss": 0.2279,
  "rmse": 0.2544,
  "optimizer": "java-sgd-m2.1",
  "optimizerVersion": "1.0",
  "iterations": 300,
  "learningRate": 0.05,
  "initialLoss": 0.2557
}
```

- 没有真实优化结果时为空（V9 种子行 `metrics` 为 NULL）；禁止写假指标。
- `optimizer` 记录实际优化器标识 `java-sgd-m2.1`（`optimizerVersion` 为 `1.0`）；`iterations`、`learningRate`、`initialLoss` 记录训练超参与初始损失，`lossEvents` 为参与损失计算的复习事件数（每卡首评不计入）。

### 6.10 `admin_audit_log.detail`

```json
{
  "schemaVersion": 1,
  "before": { "enabled": true },
  "after": { "enabled": false },
  "note": "用户申请停用"
}
```

- 只放脱敏前后值；禁止密码、token、完整译文。
- 查看答题原文的审计只记录 `attemptId`/`reason`，不把原文复制进 `detail`。

### 6.11 `app_settings.value`

按 key 定义，统一带 `schemaVersion`：

```json
{ "schemaVersion": 1, "value": 0.9 }
```

当前实际使用的 key（均带 `schemaVersion`）：

| key | 形状 | 说明 |
|---|---|---|
| `llm.tutor` | `{"schemaVersion":1,"enabled":bool,"baseUrl":"…或null","model":"…或null"}` | 答疑开关 + legacy 形态覆盖值（null=无覆盖，回退 `YILIAN_LLM_*` env；fail-closed 解析，兼容早期裸布尔值；密钥不入本键，走 `llm_provider_keys` 固定 id=`tutor`，见 §5.20）。生效优先级：目录激活 > 本覆盖 > env（API.md §8.14） |
| `llm.providers` | `{"schemaVersion":1,"providers":[{id,name,protocol,baseUrl,model}...]}` | provider 目录；`apiKey` 不入目录 |
| `llm.active` | `{"schemaVersion":1,"providerId":"…"}` | 激活 provider；激活唯一 |
| `llm.budget` | `{"schemaVersion":1,"monthlyBudgetCny":数字或null,"pricing":{"模型名":{"inputPerMillionCny":数字,"outputPerMillionCny":数字}}或null}` | 月度预算与模型定价（PRD §17 预算护栏）：未设预算=护栏不生效、未设定价=成本不计入预算；fail-closed 解析（键不存在/JSON 损坏/版本不识别按未设预算+无定价处理，条目级非法条目跳过）；管理端经 API.md §8.14 写入，判定与用量见 API.md §8.17 |

其他配置键映射：`registration.invite_required` 语义由配置 `yilian.registration.invite-required` 控制（local 默认 false，prod 默认 true），不存 `app_settings`；`fsrs.default_desired_retention` / `daily_goal.default` 的默认值分别由 `users.desired_retention`（0.900）/`users.daily_goal`（3）承载；`fsrs.default_weights` 由 V9 GLOBAL 种子行承载；`llm.monthly_budget_cny` 的预算语义由 `llm.budget` 承载。

---

## 7. 枚举总表

| 枚举 | 值 | 落库 | 说明 |
|---|---|---|---|
| `UserRole` | `USER` / `ADMIN` | `users.role` | `ADMIN` 才能访问 `/api/admin/**` |
| `BankVisibility` | `PUBLIC` / `PRIVATE` | `sentence_banks.visibility` | 官方题库 public |
| `ContentStatus` | `DRAFT` / `PUBLISHED` / `DISABLED` / `RECYCLED` / `ARCHIVED` | `sentence_banks.status`、`sentences.status` | 回收站 = `RECYCLED` + `deleted_at` |
| `PracticeMode` | `CLOZE` / `FREE` | `attempts.mode`、`reviews.mode` | 一句一卡；`reviews.mode` 为最近练习模式 |
| `AttemptKind` | `FIRST` / `RETRY` / `REVEAL` | `attempts.kind` | 只有 FIRST/REVEAL 可能触发排程 |
| `Grader` | `LOCAL` / `GRAMMAR` / `MODEL` / `HUMAN` | `attempt_gradings.grader` | 当前判分由 LOCAL 与 MODEL 复核写入 |
| `AppealKind` | `APPEAL` / `DISPUTE` | `appeals.kind` | APPEAL 走 LLM 初裁 + 人工终审；DISPUTE 用户即时排除 |
| `AppealStatus` | `PENDING` / `ACCEPTED` / `REJECTED` / `WITHDRAWN` | `appeals.status` | — |
| `ReviewState` | `NEW` / `LEARNING` / `MASTERED` | `reviews.state` | UI 三档投影 |
| `FsrsState` | `NEW` / `LEARNING` / `REVIEW` / `RELEARNING` | `reviews.fsrs_state`、`review_logs.state_*` | FSRS 内部状态 |
| `FsrsRating` | `1=AGAIN` / `2=HARD` / `3=GOOD` / `4=EASY` | `review_logs.rating`、`reviews.last_rating` | 由分数/提示/耗时派生 |
| `FsrsParameterStatus` | `CANDIDATE` / `ACTIVE` / `RETIRED` | `fsrs_parameter_versions.status` | 每个 owner 一个 ACTIVE |
| `ImportStatus` | `PREVIEWING` / `PREVIEWED` / `COMMITTING` / `COMMITTED` / `FAILED` / `ROLLED_BACK` / `EXPIRED` | `import_batches.status` | 预览与提交分离 |
| `ImportRowStatus` | `VALID` / `INVALID` / `IMPORTED` / `SKIPPED` | `import_batch_rows.status` | — |
| `ImportFormat` | `JSON` / `CSV` | `import_batches.format` | 大小上限 5MB |
| `AuditOutcome` | `SUCCESS` / `FAILURE` | `admin_audit_log.outcome` | — |
| `ErrorModule` | `account` / `content` / `practice` / `ai` / `admin` / `analytics` / `system` | `error_log.module` | 与日志 module 同源 |
| `PromptLabel` | `ACTIVE` / `CANDIDATE` | `prompt_versions.label` | 同 name 约定至多一个 ACTIVE（应用层纪律，多 ACTIVE 时取最高 version） |
| `ModelStatus` | `ONLINE` / `OFFLINE` | `llm_models.status`（未建表候选，见 §5.22） | 候选模型表 |
| `LlmPurpose` | `GRADE` / `APPEAL` / `TEST` | 未落库；场景维度由 `llm_usage.scene` 承载 | — |

### 7.1 CHECK 约束（MySQL 8.0.16+ 强制执行）

| 表 | 约束 |
|---|---|
| `users` | `role IN ('USER','ADMIN')`；`daily_goal IN (1,3,5)`；`desired_retention BETWEEN 0.800 AND 0.970` |
| `sentence_banks` | `visibility IN ('PUBLIC','PRIVATE')`；`status IN ('DRAFT','PUBLISHED','DISABLED','RECYCLED','ARCHIVED')` |
| `sentences` | `status` 同上 |
| `attempts` | `mode IN ('CLOZE','FREE')`；`kind IN ('FIRST','RETRY','REVEAL')`；`hints_used BETWEEN 0 AND 3`；`duration_ms IS NULL OR duration_ms BETWEEN 0 AND 86400000` |
| `attempt_gradings` | `grader IN ('LOCAL','GRAMMAR','MODEL','HUMAN')`；`score IS NULL OR score BETWEEN 0 AND 100`；`max_score = 100` |
| `appeals` | `kind IN ('APPEAL','DISPUTE')`；`status IN ('PENDING','ACCEPTED','REJECTED','WITHDRAWN')` |
| `reviews` | `state IN ('NEW','LEARNING','MASTERED')`；`fsrs_state IN ('NEW','LEARNING','REVIEW','RELEARNING')`；`last_rating IS NULL OR last_rating BETWEEN 1 AND 4` |
| `review_logs` | `rating BETWEEN 1 AND 4`；`state_before/state_after` 同上 |
| `fsrs_parameter_versions` | `owner_type IN ('GLOBAL','USER')`；`status IN ('CANDIDATE','ACTIVE','RETIRED')`；`owner_type='USER' OR user_id IS NULL` |
| `import_batches` | `format IN ('JSON','CSV')`；`status` 见 §7 |
| `import_batch_rows` | `status IN ('VALID','INVALID','IMPORTED','SKIPPED')` |
| `prompt_versions` | `label IN ('ACTIVE','CANDIDATE')` |
| `admin_audit_log` | `module IN ('account','content','practice','ai','admin','analytics','system')`；`outcome IN ('SUCCESS','FAILURE')` |
| `error_log` | `module IN ('account','content','practice','ai','admin','analytics','system')` |

业务校验（应用层，不能只靠数据库）：

- `users.email` 可空但非空时必须含 `@`；`username` 3–64、字母数字 `._-`。
- `sentence_versions.zh` 4–60 字；`ref` 8–300 字符；`note` 20–300 字；`chunks/blank` 满足 PRD §6 五条。
- `attempts.kind=RETRY` 时 `retry_of_id` 必填且属于同一 `user_id`/`sentence_id`/`mode`。
- `attempts.kind=REVEAL` 时 `answer.revealed=true`。
- `admin_audit_log` 的 `VIEW_ATTEMPT_RAW`、`USER_DISABLE`、`USER_DELETE`、`ROLE_CHANGE` 必须填 `reason`。

---

## 8. FSRS 设计

### 8.1 设计目标与当前排程模型

题目采用四档评分（`AGAIN` / `HARD` / `GOOD` / `EASY`）、FSRS 状态字段（`NEW` / `LEARNING` / `REVIEW` / `RELEARNING`）与稳定性/难度字段，复用 FSRS-6 可召回模型和参数优化器；**实际到期时间**由与学员端本地引擎逐值对齐的四分支排程公式推进，`fsrs_parameter_versions` 中的 ACTIVE 权重决定公式里的五个稳定度/难度常数。这样既保持游客本地练习与服务端排程节奏一致，也允许用 `review_logs` 优化权重版本并切换参数。

### 8.2 四档评分从哪来

不新增自评按钮，避免打断练习；从已有信号派生：

| 条件 | Rating | 说明 |
|---|---|---|
| `kind=REVEAL` 或 `score < 60`（含无分） | `AGAIN(1)` | 没想起来 / 看答案 |
| `60 <= score < 100` | `HARD(2)` | 部分对，仍要重打 |
| `score = 100` 且 `hints_used > 0` | `GOOD(3)` | 全对但用了提示 |
| `score = 100`、`hints_used = 0`、`duration_ms <= 60000` | `EASY(4)` | 首次全对且快 |
| `score = 100`、`hints_used = 0`、`duration_ms > 60000` 或空 | `GOOD(3)` | 全对但不轻松 |

只有 `kind=FIRST` 和「同用户同题同模式没有 FIRST 的 REVEAL」会触发排程；`RETRY` 不触发（响应带回当前卡投影，排程字段不变）。`review_logs.attempt_id` 唯一约束保证一个提交最多排程一次。

### 8.3 调度与权重参数

四分支排程公式（`PracticeServiceImpl.scheduleReview`）：

- 失败（`REVEAL` 或 `score < 100`）：新建或更新卡为 `state=LEARNING` / `fsrs_state=LEARNING`，`due_at=now+1d`，`stability`/`difficulty` 取 `failStability`/`failDifficulty`（原型种子下为 2.4/5.3），`reps+1`、`lapses+1`、`scheduled_days=1`。
- 学习中全对：`interval = min(7, scheduled_days + 2)`；`interval < 5` 保持 `LEARNING`（`fsrs_state=LEARNING`，稳定度 3.2、难度 5.1），`interval >= 5` 归档 `state=MASTERED` / `fsrs_state=REVIEW`（稳定度 40.0、难度 5.1），`due_at=now+interval 天`。
- 已归档全对：保持归档，只刷新 `reps`、`last_rating`、`last_review_at`、`last_attempt_id`。
- 新题全对、以及已有 `NEW` 卡全对：不建卡 / 不推进（答错才入队）。
- `reset`：回到 `NEW`，`due_at=now`，计数与排程痕迹清零（不写 `review_logs`）；`postpone`：`due_at` 顺延 3 天（降载顺延，不写 `review_logs`）。

权重来源：

- 排程读取 GLOBAL 且 `status='ACTIVE'` 的 `fsrs_parameter_versions` 行，经 `FsrsScheduleParams` 解码五个常数；`review_logs.weights_version_id` 记录该次排程使用的版本行。缺失或非法权重按内部错误拒绝，不静默回退。
- 权重 JSON 双形态见 §6.8：V9 原型种子为 18 维对象形（解码结果与本地引擎常量 2.4/5.3/3.2/5.1/40.0 逐值一致），优化器候选为 21 维纯数组。
- 依赖 `io.github.open-spaced-repetition:fsrs:1.0.0`（MIT）提供 FSRS-6 默认权重常量、可提取率与记忆状态模拟（优化器直接调用库对象对拍）；排程四分支公式与优化器为仓库内自研实现。
- `users.desired_retention` 默认 0.900、范围 0.800–0.970；当前仅作为账号设置存储与接口透出，四分支排程不读取该值。

### 8.4 状态机

```
（新题首次全对）--保持 NEW（不入队）
NEW / 任意状态 --失败（REVEAL 或 score<100）--> LEARNING（due=+1d，lapses++）
LEARNING --全对且 interval<5--> LEARNING（interval=min(7, scheduled_days+2)）
LEARNING --全对且 interval>=5--> REVIEW（state=MASTERED）
REVIEW --失败--> LEARNING（state=LEARNING，不复用“已掌握”掩盖遗忘）
REVIEW --全对--> REVIEW（仅刷新复习痕迹）
任意状态 --reset--> NEW（due_at=now，不写 review_logs）
任意状态 --postpone--> due_at += 3d（不写 review_logs）
```

- `fsrs_state=RELEARNING` 为枚举保留值，当前排程不写入。
- 复习队列查询：`WHERE user_id=? AND state='LEARNING' AND due_at <= now()`，按 `due_at` 升序；不额外维护“今日队列”表。
- `MASTERED` 是展示标签（`state=MASTERED` / `fsrs_state=REVIEW`），不是 FSRS 内部状态。

### 8.5 参数优化

- 数据源：指定用户的 `review_logs`（`review_id` 分组、`review_at` 排序、`rating` 1–4；每张卡首评无复习前状态，不进损失）。单次取最近最多 5000 条样本。
- 触发：管理员手动触发（`POST /api/admin/fsrs/optimize`，body 指定训练数据所属用户）；样本数 < 50 直接拒绝且不写任何行，避免过拟合与“伪优化”。
- 实现：`FsrsOptimizer`（`java-sgd-m2.1`）——FSRS-6 可召回模型 BCE 损失 + 全批中心差分梯度 + Adam（确定性、无随机种子）+ 回溯减半步长；固定 300 次迭代、初始学习率 0.05；记忆状态与可提取率直接调用 fsrs 库对象与 FSRS-6 公式对拍。
- 输出：`fsrs_parameter_versions` 新增 GLOBAL `CANDIDATE` 行（21 维纯数组权重、`sample_count`、`metrics` 见 §6.9、`reason` 记录优化目标用户、`created_by` 为触发管理员、`optimized_at`）；不自动 ACTIVE。
- 启用：管理员确认后调用 `POST /api/admin/fsrs/parameters/{id}/enable`；仅 `CANDIDATE` 可启用，同事务内旧 GLOBAL `ACTIVE` 置 `RETIRED`、候选置 `ACTIVE`，写 `admin_audit_log`（`FSRS_ENABLE`）；下一次排程起消费新权重。不提供回滚到旧版本的状态回跳（`RETIRED` 行不能经该端点重新激活），`weights`/`metrics` 不可改写。
- 实现位置：`practice/optimizer`（SGD 核心）、`practice/scheduler`（权重解码与 ACTIVE 读取）、`practice/service/impl/FsrsAdminServiceImpl`（优化与启用状态机）、`practice/controller/AdminFsrsController`（优化/列表/启用三端点，API.md §8.13）。

---

## 9. 幂等与唯一约束

| 场景 | 约束 | 行为 |
|---|---|---|
| 同一 `attemptId` 重复提交 | `attempts.id` PK | 同用户同 `answer_hash` → 200 返回已有结果；不同 → 409 `ATTEMPT_ID_REUSED` |
| 跨设备离线重放 | 同上 | 同一用户复用它，返回原结果；不重复扣复习/统计 |
| 游客升级 | 游客不落服务端 | 注册时把本地未上传 attempt 作为新用户提交；不回填 `user_id` |
| 判分复核 | `(attempt_id, sequence)` 唯一 | 追加新 grading；不覆盖 |
| 复习排程 | `(user_id, sentence_id)` 唯一（一句一卡）；`review_logs.attempt_id` 唯一 | 一次 due 周期只排一次；同一 attempt 最多排程一次 |
| 导入提交 | `import_batches.id` PK；行 `(batch_id,row_no)` 唯一 | 提交幂等；重复提交返回已有批次 |
| 注册邀请码 | `code_hash` 唯一；`used_by` 唯一 | 事务锁码；一码一人 |
| 题库/句子精确重复 | `(bank_id, active_fingerprint)` 唯一；`(bank_id, active_external_key)` 唯一 | 未删行重复硬拦；已删可重新导入 |
| Prompt 版本登记 | `(name, version)` 唯一 | 版本只增不改；并发登记冲突按 40900 收敛 |
| FSRS 激活权重 | `active_owner_key` 唯一 | 同一 owner 至多一个 `ACTIVE` |

---

## 10. 索引与分区

### 10.1 只凭访问模式建的索引

| 表 | 索引 | 访问模式 |
|---|---|---|
| `users` | `(email)`、`(username)`、`(role, enabled)`、`(deleted_at)` | 登录、后台筛选、软删过滤与匿名化扫描 |
| `invite_codes` | `(code_hash)`、`(used_by)`、`(expires_at)` | 注册校验、后台列表、过期清理 |
| `user_2fa_recovery_codes` | `(user_id)` | 登录第二步校验、清行 |
| `sentence_banks` | `(owner_id, status)`、`(visibility, status)`、`(updated_at)` | 我的题库、公共题库、最近更新 |
| `sentences` | `(bank_id, active_external_key)`、`(bank_id, active_fingerprint)`、`(bank_id, version)`、`(bank_id, status, deleted_at)`、`(current_version_id)` | 导入去重、增量拉取、练习选题、当前版本 |
| `sentence_versions` | `(sentence_id, version_no)`、`(bank_id, created_at)`、`(content_hash)` | 当前版本、回放、内容去重 |
| `import_batches` | `(bank_id, created_at)`、`(status)`、`(created_by, created_at)` | 批次列表、状态收敛、创建者查询 |
| `import_batch_rows` | `(batch_id, row_no)`、`(batch_id, status)`、`(sentence_id)` | 逐行原因、提交、回查题目 |
| `attempts` | `(user_id, created_at)`、`(user_id, sentence_id, created_at, mode)`、`(sentence_version_id)` | 统计、错题、最新一次提交、回放 |
| `attempt_gradings` | `(attempt_id, sequence)`、`(created_at)`、`(grader)` | 最新判分、审计、按判分方检索 |
| `appeals` | `(attempt_id, annotation_key, kind)`、`(sentence_id, status, chunk_index)`、`(user_id, status)` | 申诉、overlay、用户申诉列表 |
| `prompt_versions` | 唯一 `(name, version)` | 注册表取用（name + label=ACTIVE） |
| `reviews` | 唯一 `(user_id, sentence_id)`、`(user_id, state, due_at)` | 卡片唯一、到期队列与状态筛选 |
| `review_logs` | 唯一 `(attempt_id)`、`(user_id, review_at)`、`(review_id, review_at)`、`(sentence_id, mode)` | 幂等、FSRS 优化、回放 |
| `fsrs_parameter_versions` | 唯一 `(active_owner_key)`、`(owner_type, user_id, status, created_at)` | 取 ACTIVE、版本历史 |
| `admin_audit_log` | `(created_at)`、`(module, created_at)`、`(actor_id, created_at)`、`(action, created_at)`、`(target_type, target_id)` | 后台筛选 |
| `error_log` | `(created_at)`、`(module, created_at)`、`(trace_id)`、`(user_id, created_at)` | 后台检索 |
| `llm_usage` | `(user_id, created_at)`、`(sentence_id)`、`(created_at)` | 用户聚合、按题排障、时段报表/清扫 |
| `llm_provider_keys` | 主键 `(provider_id)` | 按条目 id 查密钥 |
| `app_settings` | 主键 `(key)` | 配置读取/upsert |
| `idempotency_record` | 唯一 `(owner_id, scope, idempotency_key)`、`(expires_at)` | 通用幂等、过期清理 |
| `spring_session` | 唯一 `(SESSION_ID)`、`(EXPIRY_TIME)`、`(PRINCIPAL_NAME)` | 会话读写、过期清理、按用户吊销 |
| `spring_session_ATTRIBUTES` | 主键 `(SESSION_PRIMARY_ID, ATTRIBUTE_NAME)` | 会话属性读写、孤儿清理 |

**不建**：全文索引、JSON 多值索引、向量索引。AGENTS §7 禁止在未实测慢查询前上；后台日志关键字检索用 `LIKE`，等有慢查询证据再加。

### 10.2 分区

| 表 | 分区 | 保留 | 清理 |
|---|---|---|---|
| `error_log` | `RANGE (TO_DAYS(created_at))` 月分区 | 30 天 | `DROP PARTITION`，任务可重入 |
| `admin_audit_log` | `RANGE (TO_DAYS(created_at))` 月分区 | 1 年 | `DROP PARTITION`，任务可重入 |

- 分区表主键必须含 `created_at`：`PRIMARY KEY (id, created_at)`。
- 应用层不做 `DELETE FROM error_log/admin_audit_log`；保留期用分区 DDL。
- 迁移时预建当前月 + 未来 3 个月分区；`PartitionMaintenanceJob` 定时补未来分区并按保留期 DROP。
- `attempts`、`review_logs` 不分区；`review_logs` 是 FSRS 优化数据，不能按短期清理。

---

## 11. 保留与删除

| 数据 | 策略 |
|---|---|
| `users` | 软删 30 天后匿名化（日调度）：身份字段处置见 §5.1 匿名化口径；答题/审计保留 |
| `sentence_banks` / `sentences` | 软删进回收站；不硬删；删除 bump `version` |
| `sentence_versions` | 永不删除；随题目保留 |
| `attempts` / `attempt_gradings` | 只增不改；当前不按 90 天清理，保留完整历史（append-only 与错题/复习回放优先） |
| `review_logs` | 只增不改；当前不清理，至少保留至 FSRS 优化所需（不短于 2 年） |
| `admin_audit_log` | 1 年，月分区 DROP |
| `error_log` | 30 天，月分区 DROP |
| `import_batches` / `import_batch_rows` | 策略：批次 1 年；原文件 30 天；行级 raw 90 天（当前无自动清理任务，按需清理） |
| `llm_usage` | 只增不改；当前未设自动清理，按需经 `idx_llm_usage_created` 清扫 |
| `app_settings` | 长期；变更写审计 |

**调度任务登记**：`AccountAnonymizationJob`（system/job）——每日扫
`deleted_at <= now-30d AND anonymized_at IS NULL` 逐用户匿名化；幂等重入（已匿名化不再命中、
重复跑零变更）；单用户独立事务，单个失败只记日志不阻塞批次；冷静期天数走配置键
`yilian.account.anonymize-grace-days`（默认 30，与删号回执 anonymizeAtUtc 同键读取，不漂移），
调度 cron 走 `yilian.account.anonymization-cron`（默认每日 03:40）。审计口径：匿名化是自动化动作，
操作者为调度任务而非管理员，不落 `admin_audit_log`（该表以管理员操作者为语义前提）；自动化可见性由
结构化日志承接（逐用户一行含 userId/deletedAt/anonymizedAt），删号行为本身已有 SELF_DELETE 审计行。

**禁止**：硬删题目、级联删 attempt、原地 UPDATE 覆盖历史分数、删除 `sentence_versions`。

---

## 12. 迁移顺序与 Flyway 规划

### 12.1 当前迁移清单

| 版本 | 迁移文件 | 内容 |
|---|---|---|
| V1 | `V1__baseline.sql` | 建 `app_user`（V5 迁移为 `users` 并补字段）、`spring_session`、`spring_session_attributes`（V12 对齐运行时表名） |
| V2 | `V2__error_log.sql` | 建 `error_log`（V5 重建字段与分区） |
| V3 | `V3__operation_log.sql` | 建 `operation_log`（V5 迁移后删除） |
| V4 | `V4__rate_limit_idempotency.sql` | 建 `idempotency_record` |
| V5 | `V5__account_and_admin_audit.sql` | `app_user` 迁移为 `users` 并补字段；建 `invite_codes`、`app_settings`、分区 `admin_audit_log`；`error_log` 改真实 `user_id`+`operator` 并月分区；`idempotency_record` 增 `owner_id` 并重做唯一键；迁移 `operation_log` 数据后删除该表 |
| V6 | `V6__import_batches.sql` | 建 `import_batches`、`import_batch_rows` |
| V7 | `V7__content_core.sql` | 建 `sentence_banks`、`sentences`、`sentence_versions` 与不可变触发器 |
| V8 | `V8__practice_core.sql` | 建 `attempts`、`attempt_gradings`、`appeals`、`reviews`、`review_logs`、`fsrs_parameter_versions` 与 append-only 触发器 |
| V9 | `V9__review_card_single.sql` | 复习卡唯一键收敛 `(user_id, sentence_id)`（一句一卡）；播种 GLOBAL FSRS 原型权重行 |
| V10 | `V10__drop_fks_index_tuning.sql` | 移除全部物理外键（改为 §4.5 逻辑外键）；调整 `reviews`、`error_log`、`attempts` 三处索引 |
| V11 | `V11__active_external_key_llm_usage.sql` | `sentences` 增 `active_external_key` 生成列与 `uk_sentence_active_external`，删除 `uk_sentence_bank_external`；建 `llm_usage` |
| V12 | `V12__session_attributes_case_align.sql` | 属性表更名为 `spring_session_ATTRIBUTES`，对齐 Spring Session JDBC 运行时拼写 |
| V13 | `V13__prompt_versions.sql` | 建 `prompt_versions`；幂等播种 ask / review / appeal 首版 ACTIVE 行 |
| V14 | `V14__llm_provider_keys.sql` | 建 `llm_provider_keys`（`provider_id` 主键、AES-GCM 密文、`key_last4`、`updated_at`） |
| V15 | `V15__user_totp_2fa.sql` | `users` 增 `totp_secret_cipher` / `totp_enabled` / `totp_enrolled_at`；建 `user_2fa_recovery_codes` |
| V16 | `V16__llm_usage_estimated_cost.sql` | `llm_usage` 增 `estimated_cost_micro_cny BIGINT NULL` |
| V17 | `V17__user_anonymized_at.sql` | `users` 增 `anonymized_at DATETIME(6) NULL`（位于 `deleted_by` 之后，复用 `idx_users_deleted_at`，不新增索引） |

下一支迁移从 **V18** 起顺序递增；不跳号、不改写已应用迁移。当前 schema 不含用户日统计与模型目录/模板表（见 §2、§5.17、§5.22）。

规则：

1. 已应用迁移不改写（含注释）；新增变更一律使用新版本号，文件名 `V{n}__snake_case.sql`。
2. `spring.flyway.out-of-order=false` 在所有 profile 固定；不靠 out-of-order 掩盖版本错位。
3. 迁移前快照与恢复流程见 `docs/BACKUP-RESTORE.md` §4；已应用迁移 checksum 对齐（flyway repair）见 `docs/BACKUP-RESTORE.md` §5；快照文件不进 git。
4. 单个 `V*` 文件内按「表 → 索引 → 约束 → 触发器 → 分区」顺序；不要跨文件循环依赖。
5. `sentence_versions` 的不可变触发器随建表立即创建；`attempts` / `attempt_gradings` / `review_logs` 同理。
6. `error_log` / `admin_audit_log` 的分区建表语句与索引一起落；后续月份由 `PartitionMaintenanceJob` 补，不走 Flyway。
7. 禁止手改生产库；未知异常/业务变更一律经新迁移与发布流程。

### 12.2 前置快照

- 本地与生产迁移前快照、binlog 位点及恢复步骤按 `docs/BACKUP-RESTORE.md` §4 执行；快照文件不进 git。
- 已应用迁移的 checksum 对齐（flyway repair）按 `docs/BACKUP-RESTORE.md` §5 执行。
- 季度恢复演练按 `docs/BACKUP-RESTORE.md` §7 执行。

### 12.3 测试库

- `yilian_test` 由集成测试创建，可 `DROP DATABASE` 后重建；重建与恢复步骤见 `docs/BACKUP-RESTORE.md` §5。
- 测试不使用 `out-of-order`；本地 `application-local.yml` 不启用 `spring.flyway.out-of-order=true`。

---

## 13. 决策记录

| 主题 | 当前决定 | 理由 / 取舍 |
|---|---|---|
| 提交与判分 | `attempts` 存一次提交，`attempt_gradings` 存每次判分/复核/改判；两者 append-only；重复 `attemptId` 返回原结果；游客只落本地 | 幂等、改判追加、统计不污染；不采用单表 UPDATE 或复核写新 attempt |
| 句子身份与内容快照 | `sentences` 存身份/当前版本指针/银行级游标，`sentence_versions` 存不可变内容 | 改题可回放、增量 tombstone、导入回滚；不采用只原地更新 `sentences` 或另建 `content_changes` |
| 软删口径 | 统一 `deleted_at` / `deleted_by`；`enabled` 只表示启停 | 避免“disabled 当删除”歧义；不采用 `is_deleted` 布尔 |
| 时间口径 | 全库 UTC `DATETIME(6)`；`reviews.due_at` 为 UTC 到期瞬间；日界用用户 IANA 时区；`stat_date DATE` 仅用于候选日聚合 | `DATE` 无法表达跨时区到期瞬间；不采用全库本地时间 |
| 审计与日志标识 | `admin_audit_log`/`error_log` 存真实 `actor_id`/`user_id` 与快照名；JSON 日志脱敏 | 后台可按用户检索；脱敏只作用于日志输出 |
| 复习排程 | 四档评分 + FSRS-6 状态/稳定性字段；到期按与本地引擎对齐的四分支公式推进，消费 GLOBAL ACTIVE 权重版本；优化器独立产出候选权重 | 保持本地游客与服务端节奏一致，同时复用 FSRS-6 模型与参数优化；不采用完整 FSRS 调度器的学习步/模糊化路径 |
| 导入流程 | 预览 → 提交 → 批次查询/回滚，`import_batches` + `import_batch_rows` 记录逐行原因 | 支持行级校验与整批回滚；不采用上传→PROCESSING→resume 的异步轮询 |
| 表名 | 统一使用 `users`、`admin_audit_log`、`import_batches`、`import_batch_rows` | 与 PRD §8/§18 对齐；不保留旧实体名映射 |
| 索引策略 | 不建全文索引、JSON 多值索引、向量索引；后台日志用 `LIKE` | AGENTS §7 禁止在未实测慢查询前引入；等有慢查询证据再加 |
| 迁移纪律 | Flyway 版本连续（当前 V1–V17，下一支 V18 起）；禁用 out-of-order；已应用迁移不改；测试库可重建 | 迁移必须可复现；不靠 out-of-order 掩盖版本错位 |
| attempts 保留 | 不按 90 天清理，保留 append-only 历史 | PRD §16 的 90 天保留与 AGENTS §2.5 冲突；错题/复习回放优先 |
| ID 类型 | 内部 ID `BIGINT AUTO_INCREMENT`；attempt `CHAR(36)` UUID；sentence `CHAR(26)` ULID；对外 JSON 中 BIGINT 序列化为字符串 | 避免 JS 精度问题；客户端 UUID 支撑幂等 |
| 响应信封 | REST 统一 `ApiResponse` + `ApiCode`，不使用 `ProblemDetail` | AGENTS §3.6 契约；前端已按信封实现 |
| 邀请码 | 只存规范化邀请码的 SHA-256 与前缀；一码一人（`used_by` 唯一） | 不在库中存明文凭据；可展示列表 |
| 申诉 overlay | 已通过申诉作为 `appeals` overlay 参与后续判分，不物理追加 `sentence_versions.chunks[].answers` | 已发布题目不可变，避免原地 UPDATE；不新建内容版本 |
| 不建表 | 不建 `practice_sessions`、`user_settings`、`sentence_answer_variants` | 分别可派生、并入 `users`、用 `appeals` overlay 表达 |
| FSRS 依赖 | 使用 `io.github.open-spaced-repetition:fsrs:1.0.0`（MIT）；优化器为仓库内自研 SGD 实现 | 复用官方 FSRS-6 常量与可提取率/记忆状态公式；避免自研调度库或外部 sidecar |
| attempts 幂等 | 以 `attempts.id` 主键为准；同 ID 不同载荷返回 409 | 唯一致约兜底；离线重放返回成功；不经过通用 `idempotency_record` |
| review_logs 保留 | 不按 90 天清理，至少保留 2 年 | FSRS 参数优化需要完整历史；不与 attempts 一起短期清理 |
| UI 三档投影 | `state=NEW/LEARNING/MASTERED` 与 `fsrs_state` 并存；学习分支间隔 ≥5 归档为 `MASTERED`/`REVIEW`；失败回炉 `LEARNING` | 保留 PRD 三档展示，又不丢 FSRS 内部状态；不直接用四态展示 |
| 日志分区 | `error_log`/`admin_audit_log` 按 `created_at` 月分区，保留期用 `DROP PARTITION` | 避免大表行级 DELETE；满足 30 天/1 年保留 |
| 迁移前快照 | 迁移前留存可恢复快照；生产禁止 `flyway clean` | AGENTS §3 迁移前快照要求；流程见 `docs/BACKUP-RESTORE.md` §4–§5 |

---

## 14. 需求与字段映射约定

当前数据模型以 §2–§13 为当前状态；新增需求按以下规则落位：

- 仅涉及接口行为或展示：更新 `docs/PRD.md` 与 `docs/API.md`，不改 schema。
- 涉及表、字段、约束、索引或保留策略：先更新本文件（§5–§11），再新增 Flyway 迁移（§12），并同步 `docs/API.md`、`server/` 实体/DTO 与 `web/`/`admin/` 类型。
- 优先复用既有结构：可由 `attempts`、`reviews`、`review_logs`、`sentence_versions` 派生，或由 `appeals` overlay 表达的需求不新增表。
- 未建表候选（`user_daily_stats`、`llm_providers`、`llm_models`、`prompt_templates`）仅在需求确认后按新迁移引入，不改写既有迁移。

---

## 15. 当前默认值与约定

| 项 | 当前口径 |
|---|---|
| FSRS 四档映射 | 由 `kind`、`score`、`hints_used`、`duration_ms` 派生，见 §8.2；不新增自评按钮 |
| FSRS 排程节奏 | 失败/看答案次日到期；学习中全对间隔 `min(7, scheduled_days+2)`，达到 5 归档；已归档全对只刷新痕迹，见 §8.3 |
| FSRS 权重 | 默认消费 V9 GLOBAL 原型种子；管理员可经优化器产出 21 维候选并启用为 ACTIVE；单 owner 至多一个 ACTIVE，见 §5.13、§8.5 |
| 邀请码 | 注册是否强制由配置 `yilian.registration.invite-required` 控制（local 默认 false，prod 默认 true）；邀请码只存 SHA-256 与前缀 |
| attempts 保留 | 当前不按 90 天清理，append-only 历史完整保留 |
| 账号删除 | 软删后 30 天冷静期（配置 `yilian.account.anonymize-grace-days` 默认 30），到期由 `AccountAnonymizationJob` 匿名化 |
| 第三方依赖 | `io.github.open-spaced-repetition:fsrs:1.0.0`（MIT）；优化器内置 `java-sgd-m2.1`，不依赖 Python/sidecar |
| 迁移基线 | 当前迁移 V1–V17；下一支从 V18 起；快照与 repair 见 `docs/BACKUP-RESTORE.md` §4–§5 |

---

## 16. 当前落地状态与实现约定

- 表结构以 `server/src/main/resources/db/migration/` 的 V1–V17 为最终事实；JPA 实体放模块 `entity`，复杂查询返回 DTO/VO，不维护两套映射（AGENTS §3.1）。
- 全部物理外键已移除，逻辑关系与应用层校验见 §4.5；幂等与去重由唯一索引兜底（§9）。
- 不可变表触发器、软删、月分区、保留策略与调度任务见 §4.3、§10.2、§11。
- 已落地能力：账号/2FA/恢复码/匿名化、题库与不可变句子版本、导入批次、答题/判分/申诉/复习/权重优化、Prompt 版本、LLM 用量与 provider 密钥、审计与异常分区、系统配置。
- 下一支迁移从 V18 起；字段变更顺序：本文件 → Flyway 迁移 → 实体/DTO → `docs/API.md` 与前端类型。

---

## 17. 变更约定

本文件是当前数据模型的唯一事实源，随代码与迁移保持同步；历史改动见 git 提交历史。

- 新增或修改表、字段、约束、索引、分区或保留策略：先更新本文件，再新增 Flyway 迁移（§12），并同步 `docs/API.md`、实体/DTO 与前端类型。
- 已应用迁移不可改写（含注释）；下一支版本从 V18 起。
- 本文件只描述当前 schema 与当前设计约定。
