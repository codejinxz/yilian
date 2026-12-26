# 译练（yilian）SQL 设计约定

本文件是 `sql-expert` 的项目级 sql-profile，约束新建表、新建字段、新建索引与新写 SQL；不主动连库执行，执行权与审批归调用方。当前已应用迁移 V1–V17，已应用迁移不改写。

依据：`server/src/main/resources/db/migration/V1__baseline.sql`–`V17__user_anonymized_at.sql`、`server/src/main/resources/application.yml`、`application-prod.yml`、`server/config/application-local.yml.example`、`server/src/main/resources/mapper/*.xml`、`server/pom.xml`、`docs/DATA-MODEL.md`、`docs/NAMING.md`、`AGENTS.md`、`docs/BACKUP-RESTORE.md`、`docs/BOOTSTRAP.md`。事实源优先级：迁移 DDL 与实际源码高于设计文档；发现不一致先登记，不在约定里默默按文档执行。

## 数据库与方言

- 数据库：MySQL 8 + InnoDB，`utf8mb4` / `utf8mb4_0900_ai_ci`。CI 使用 `mysql:8.4` 镜像，本地为 MySQL 8.0.x；按 MySQL 8 语法书写，不沿用 MySQL 5.7 的限制与写法。
- 连接与配置：`server/src/main/resources/application.yml` 的 `spring.datasource` 读取 `YILIAN_DB_URL`、`YILIAN_DB_USERNAME`、`YILIAN_DB_PASSWORD`、`YILIAN_DB_POOL_SIZE`（池大小默认 10，最小空闲 2，连接超时 5s）。本机 `server/config/application-local.yml` 由 `.example` 复制、gitignored，经 `spring.config.additional-location` 加载；生产只从环境变量/secret 读取，不读 `.env`。凭据不写入本文件、迁移、SQL 或版本库。
- JDBC URL 默认带 `connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true`；`spring.jpa.properties.hibernate.jdbc.time_zone=UTC`。两者共同保证无时区的 `DATETIME` 列按 UTC 读写，不改回本地时区。
- 其它固定项：`spring.jpa.open-in-view=false`、`spring.jpa.hibernate.ddl-auto=validate`（表结构只由 Flyway 演进）、`spring.flyway.enabled=true`、`validate-on-migrate=true`、`locations=classpath:db/migration`。Hikari 连接池只在单机小规模下使用，扩池前先排查慢查询与连接占用。
- 时间口径：所有时间列用 `DATETIME(6)` 存 UTC，DDL 默认 `CURRENT_TIMESTAMP(6)`；禁止 `TIMESTAMP`（会受服务器或会话时区影响）。日界不是按 UTC 切：按用户 IANA 时区（`users.timezone`）换算成 UTC 半开区间再查询；管理端日志日期筛选的日界时区 `yilian.admin.day-zone` 默认 `Asia/Shanghai`。`DATE` 只用于本地日期口径（见 DATA-MODEL §4.4），不用来表达到期瞬间。
- MySQL 8 可用 `CHECK`、原生 `JSON`、生成列、`FOR UPDATE`、分区、`EXPLAIN ANALYZE`；标识符遇到保留字（如 `key`）用反引号。

## 结构与迁移

- 迁移目录与命名：`server/src/main/resources/db/migration/`，Flyway 版本号递增（现有最新 V17，下一支从 V18 起），文件名 `V{n}__{描述}.sql`。已应用迁移只增不改；连注释改写也会改变 checksum，已有库需按 `docs/BACKUP-RESTORE.md` §5 执行 repair。不得手改生产库或绕过 Flyway。
- 新迁移：文件头用中文写清改什么、前置条件、影响面与回滚口径；先按 BACKUP-RESTORE 流程用 `scripts/snapshot.ps1` 留快照，在非生产验证，再走发布流程。MySQL 的 DDL 隐式提交、不能靠事务回滚，唯一可靠回滚是恢复执行前的备份。生产 DDL 的锁影响与上线顺序由调用方确认。
- 表结构事实位置：迁移 DDL；JPA 实体在各模块 `entity`；MyBatis 查询在 `server/src/main/resources/mapper/*.xml`。当前表的职责域：账号/会话 `users`、`invite_codes`、`app_settings`、`spring_session*`、`user_2fa_recovery_codes`；内容 `sentence_banks`、`sentences`、`sentence_versions`、`import_batches`、`import_batch_rows`；练习 `attempts`、`attempt_gradings`、`appeals`、`reviews`、`review_logs`、`fsrs_parameter_versions`；AI `llm_usage`、`prompt_versions`、`llm_provider_keys`；日志 `admin_audit_log`、`error_log`；幂等 `idempotency_record`。新增表先对照同域现有表，不套用参考项目的审计六列 / `version` 模板——本库各表的列集合按职责不同。
- 分区表：`admin_audit_log`、`error_log` 按 `created_at` 的 `RANGE (TO_DAYS(created_at))` 月分区，含 `p_future`；分区由 `PartitionMaintenanceJob` 预建，并按保留期 `DROP PARTITION`。查询必须带 `created_at` 范围（半开区间）以触发分区裁剪；不要按行 DELETE 清保留期。分区表的唯一键/主键必须包含分区列（如 `admin_audit_log` 主键 `(id, created_at)`）。

## 命名与索引约定

- 表名、字段名用小写蛇形；沿用现有表的单复数与命名，不为新表另造前缀。内部主键 `BIGINT AUTO_INCREMENT`；`attempts.id` 为 `CHAR(36)`（客户端 UUID，幂等），`sentences.id` 为 `CHAR(26)`（ULID）。对外 JSON 的 BIGINT 序列化为字符串，SQL 层不改类型。
- 索引与约束命名：唯一键 `uk_*`、普通索引 `idx_*`、CHECK `chk_*`。V10 起物理外键全部移除，`fk_*` 只存在于历史迁移，不新建 `FOREIGN KEY`；关系完整性由应用层在写路径与事务内校验，保留支撑查询的 `idx_*`。
- 业务唯一性以数据库唯一键为最终依据，不用“先查再插”保证幂等或去重。软删表的唯一性用生成列：`GENERATED ALWAYS AS (IF(deleted_at IS NULL, <业务键>, NULL)) STORED` 再建唯一键（V7 的 `active_fingerprint`、V11 的 `active_external_key` 是先例）。
- 状态/枚举列用 `VARCHAR` + `CHECK` 限定（如 `chk_attempt_mode`、`chk_audit_outcome`），数值边界同样用 CHECK；不依赖应用层枚举或数据库 ENUM 类型兜底。
- 索引按真实 WHERE / JOIN / ORDER BY 建联合索引并遵守最左前缀。现有高频形状：attempt 列表 `(user_id, created_at)`、答题历史 `(user_id, sentence_id, created_at, mode)`、复习 due `(user_id, state, due_at)`、审计日志 `(module, created_at)`。未实测慢查询前不引入全文索引、向量库或额外索引；索引调整必须附 `EXPLAIN` 依据，不凭字段顺序断言会命中。
- 索引列不要套函数或做隐式类型转换；范围条件用半开区间（`>= ? AND < ?`），避免把范围列放在联合索引前导位置后接等值条件。

## 只增不改、软删与可变表

- 由数据库触发器强制拒绝 UPDATE/DELETE 的四张表：`sentence_versions`、`attempts`、`attempt_gradings`、`review_logs`。改判 = 向 `attempt_gradings` 追加新 `sequence`（唯一键 `uk_grading_attempt_sequence`），不覆盖旧分；改题 = 新增 `sentence_versions` 行并移动 `sentences.current_version_id`。
- 应用层只 INSERT、不提供 UPDATE/DELETE 的表还包括 `admin_audit_log`、`error_log`、`llm_usage`；前两张没有 UPDATE/DELETE 触发器（现状以迁移为准），保留期只走分区 DROP。不要因为缺少触发器就手写 UPDATE/DELETE。
- 可变表只在各自 Service 的写路径内更新，并按 API 要求留下审计：`users`、`sentences`、`sentence_banks`、`import_batches`、`import_batch_rows`、`appeals`、`reviews`、`prompt_versions`（只允许 label 流转，行内容 name/version/content 不改写）、`llm_provider_keys`（密钥密文 upsert / 删除）等。
- 删除一律软删：业务回收站用 `deleted_at` / `status=RECYCLED`；`users` 软删后 30 天由调度匿名化，不物理删行；`attempts`、`attempt_gradings`、`review_logs`、`sentence_versions` 永不删除。不得硬删父表行制造孤儿引用，也不得引入 `ON DELETE CASCADE` 语义。
- 幂等以数据库唯一约束为准（`uk_*`），唯一键冲突按既有记录 / 业务语义收敛；缺失的唯一性要加到表上，而不是写在 SQL 注释里。

## JPA + MyBatis 分工与事务

- 写入与单表 CRUD 走 JPA；复杂查询、统计、报表走 MyBatis；同一张表不维护两套映射。JPA 实体只放模块 `entity`；MyBatis 只返回 DTO / VO，不另建 DO，不反灌 JPA 实体。两者共用同一个 DataSource 与事务管理器；跨表写必须在同一个 Service 的 `@Transactional` 内。
- JSON 列：JPA 用 `@JdbcTypeCode(SqlTypes.JSON)`；MyBatis 用 TypeHandler。不要用字符串拼接修改 JSON。
- MyBatis 配置：`mybatis.mapper-locations=classpath*:mapper/**/*.xml`、`map-underscore-to-camel-case=true`、`arg-name-based-constructor-auto-mapping=true`、`cache-enabled=false`。Mapper 接口在模块 `dao.mybatis` 包，SQL 在 `server/src/main/resources/mapper/*.xml`；业务代码只依赖 `dao` 包下以 `Dao` 结尾的接口（JPA 适配器在 `dao/jpa`，MyBatis 适配器在 `dao/mybatis`），Controller 不得直接调用 Dao。
- 事务标注：写事务统一 `@Transactional(rollbackFor = Exception.class)`，只读用 `@Transactional(readOnly = true)`，不允许裸 `@Transactional`（Checkstyle `BareTransactional`）；Service 接口与 `service.impl/*Impl` 分层，跨模块只经 Service 接口。事务传播或回滚边界的修改要补集成测试。
- 并发与幂等：以数据库唯一约束、条件 UPDATE（受影响行数校验）兜底；不要用应用层“查重后插入”替代唯一约束，也不要吞唯一键冲突。需要悲观锁时显式 `SELECT ... FOR UPDATE`，并限定走索引的少量行。

## SQL 写法约定

- 参数化：MyBatis 用 `#{}` 绑定；不得用 `${}` 拼接用户输入、排序、列名或表名；动态排序 / 列名 / 方向走服务端白名单。JPA 用命名参数或占位符，不拼 SQL 字符串。
- 只取需要的列：列表、分页、聚合显式列出字段，禁止无脑 `SELECT *`；不要为了列表拉 `answer`、`result`、`stack_trace`、`detail` 等大 JSON / TEXT 列。
- 每条列表查询必须有明确 WHERE 与上限（`LIMIT` / 分页）；先确认口径再写 `COUNT`。分区表必须带 `created_at` 范围；软删表默认 `deleted_at IS NULL`（回收站、审计场景显式例外）。
- UPDATE / DELETE 先写等价 SELECT 确认命中范围与样本，只在非生产库执行探测；WHERE 必须明确，批量拆小批；禁止全表 UPDATE / DELETE。生产库只走 Flyway 迁移或经确认的数据修复，不手改。
- 不新增存储过程，也不把业务逻辑塞进触发器；触发器只用于只增表的不可变防线。`EXPLAIN` 可在非生产验证；`EXPLAIN ANALYZE` 会真实执行被分析的语句，仅在确认非生产后使用；性能结论必须带数据规模前提与执行计划证据。

## 安全边界、敏感数据与禁区

- 凭据与密钥：`users.password_hash` 只存 BCrypt 哈希；`users.totp_secret_cipher`、`user_2fa_recovery_codes.code_hash`、`llm_provider_keys.secret_cipher` 是密文 / 哈希列，明文密钥只经环境变量或受控服务读取。通用查询、报表、导出、日志都不得输出这些列或明文；SQL 中不写凭据、不把密钥拼进语句。
- 答题原文与判分内容：`attempts.answer`、`attempt_gradings.result`、`appeals` 的申诉 / 裁决文本属于敏感内容。不得写批量浏览或导出原文的 SQL 或报表；管理端查看原文只能走已实现且带必选 reason + 审计的受控流程（单条 attempt），不得绕过审计直查；原文和完整译文不得进日志、异常表、缓存或埋点。
- 日志 / 审计表只写入脱敏后的元数据（traceId、模块、动作、结果、耗时、必要的原因 / 对象 id），不写入密码、token、完整译文、原始答卷。`error_log` 只记未知异常，不把业务校验错误写入。
- 权限在服务端：`/api/admin/**` 需 `ROLE_ADMIN`，前端隐藏不算权限。SQL 只承载数据访问，不负责授权逻辑；敏感读接口必须在服务层先做鉴权与审计落库，不要通过 Dao 绕过。
- 禁区 / 脱敏 / 审批：仓库当前未单列绝对禁查的库表；生产库（连接串、库名或环境不确定时一律按生产）禁止直接写与导出。未授权时不得以“脱敏查询”名义绕过原文审计；写操作审批人未在仓库明确指定，默认需项目主人明确确认并在非生产验证后执行。

## 常用验证

- 后端测试：`cd server; .\mvnw.cmd test` 会连真实 MySQL 测试库（默认 `yilian_test`，可用 `YILIAN_TEST_DB_NAME`、`YILIAN_TEST_DB_HOST` 等环境变量覆盖），不 skip；测试库不能指向开发库或生产库。前端门禁另走 `pnpm --dir web test`。
- 元数据：用 `SHOW CREATE TABLE ...`、`information_schema` 查表、索引、分区；核对 `flyway_schema_history` 已应用版本（当前至 V17）。这些是元数据探测，不读业务行。
- 执行计划：`EXPLAIN` 在非生产检查 `key` / `rows` / `Extra`；`EXPLAIN ANALYZE` 仅在确认为非生产后使用。涉及新索引或改写慢查询时，把验证所用数据规模与计划一并记录。
- 数据修复 / 迁移前：先读 `docs/BACKUP-RESTORE.md`，用 `scripts/snapshot.ps1` 留快照；恢复脚本默认拒绝主库与系统库。不要自行对生产执行 restore 或清理 SQL。

## 新迁移自检清单

- [ ] 新迁移从 V18 起顺序追加、已有脚本未改；文件头写清目的、前置条件、影响面与回滚口径；迁移前快照已备、非生产已验证。
- [ ] 新表用 InnoDB + `utf8mb4_0900_ai_ci`；主键与关联列类型对齐现有表；时间列 `DATETIME(6)` UTC + `CURRENT_TIMESTAMP(6)`；不新建物理外键。
- [ ] 按表职责确定只增还是可变；需要数据库强制不可变的表配齐触发器；考虑软删唯一性（生成列 + 唯一键）与幂等唯一键。
- [ ] 索引命名 `uk_*` / `idx_*` / `chk_*`，联合索引匹配真实查询并有 `EXPLAIN` 依据；未为臆测的需求加全文或向量索引。
- [ ] 写入路径归 JPA 或 MyBatis 且只有一套映射；跨表写在同一事务；事务标注符合 `NAMING.md`；JSON 列用规定映射。
- [ ] 参数化 `#{}`，无 `${}` 拼接；列表有 WHERE / LIMIT；分区表带 `created_at` 范围；软删表带 `deleted_at IS NULL`；UPDATE / DELETE 有影响面核对。
- [ ] 敏感列不进入通用查询、日志、报表或导出；原文访问走必选 reason + 审计的受控流程；凭据不落库、不落日志。

## 现状注记与待确认

- 现行约束以 V1–V17 迁移与源码为准：V10 已移除全部物理外键；`admin_audit_log`、`error_log` 为月分区表，保留期分别默认 1 年、30 天；`spring_session_ATTRIBUTES` 为运行时精确表名（Linux 区分大小写）。
- 触发器现状：迁移只为 `sentence_versions`、`attempts`、`attempt_gradings`、`review_logs` 建了 `BEFORE UPDATE` / `BEFORE DELETE` 触发器；`admin_audit_log`、`error_log`、`llm_usage` 的只增纪律是应用层约定，设计文档中“这些表也由触发器强制”的表述与实际迁移不一致，按迁移现状理解。
- 待确认：禁区表 / 库清单、脱敏规则、写操作审批人（仓库未明确指定；默认按高风险流程处理）。生产连接与真实业务行数据未被本约定验证。
