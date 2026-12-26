# AGENTS.md · 译练项目契约

> 任何会话、贡献者、AI agent 开始工作前先读这一份。
> 本文件约束不可协商的红线、架构底线与协作方式；`docs/PRD.md` 约束「做什么」，细分规范见 §8 文档索引。
> 最后更新：2026-12-27 · 修改本文件需经用户（项目负责人）明确确认（流程见 §9）。
> 规则顺序：用户当前明确要求 > 现行规范（含红线）> 历史记录。
> 红线 = §2 全部 + §7 全部 + §3.7 中标 `[红线]` 的边界条款。用户要求覆盖红线时，AI 必须停下指出冲突条款与影响，取得用户对具体条款的显式确认（如「确认覆盖 §2.5」）后才可执行，并同步修改本文件。

## 1. 项目与信息源

面向中文母语者的**中译英刻意练习** PWA：一屏一句，语块填空或整句翻译，即时批改，错题复习。

- 现行文档入口统一放在 §8；不要凭记忆、旧计划或旧评审实现。
- 代码与迁移是当前事实。描述与实现不一致时，以代码 / 迁移为准并立即修正文档；要改变行为时，先更新对应文档并取得用户确认，再改实现。

## 2. 不可协商的产品规则

1. **一屏一句**。不做仪表盘式首页；「今日」只做启动台，一次点击进第一题。
2. **本地优先**。能本地判定的不调模型；模型只做增强，失败必须降级。
3. **批改可解释、可申诉**。每条批注要有考点标签；「不认同」可排除该条错题。
4. **改对才过**。答错必须重打参考译文，或显式选择「看答案，记为学习中」。
5. **错题不删除**。答题记录与审计日志只增不改；删除一律软删。
6. **原文默认不可见**。管理员查看答题原文（用户输入的作答原文）必须选原因并写审计；不批量导出。
7. **权限在服务端**。前端隐藏不算权限；`/api/admin/**` 必须服务端鉴权。
8. **不贴等级标签**。定级只说「先从哪档开始，N 题后自动校准」。
9. **所有自动化可见、可撤销、有理由**。包括降载、顺延、批量操作。
10. **不做**：排行榜、惩罚性打卡、抽奖、AI 外教（题目答疑≠AI 外教——答疑是面向答题者的被动应答，只解读当前题目与批注，不主动教学、不自由对话、不参与判分，见 PRD §5.4）、无限 AI 题库、开放 UGC。

## 3. 技术约定

- 技术栈：Java 25、Spring Boot 4.1.2、MySQL 8、Flyway；前端见 §3.5。
- 数据：全 UTC 存储（`DATETIME(6)`），展示按用户 IANA 时区，日界用 `LocalDate.now(ZoneId)` 计算。完整 SQL 规范见 [sql-profile.md](sql-profile.md)。
- 迁移：Flyway 顺序追加，已应用迁移不改写（注释也会改 checksum；需要时先按 BACKUP-RESTORE §5 repair）；禁止手改生产库；迁移前按 BACKUP-RESTORE 留存可恢复快照。
- 判分 append-only：`attempts` 绑定 normalizer / rubric / prompt / model 版本；改判写新记录（新的 `attempt_gradings` 行，不覆盖历史）。
- 密钥只进环境变量、secret，或经管理端 AES-256-GCM 加密后入库；主密钥只来自环境变量，prod 缺失 fail-fast；密文不回显、不进日志。仅 local 的 `server/config/application-local.yml` 可用本机开发值，且禁止复用。
- 不引入消息队列、K8s、多副本；需要时先写决策记录并取得确认。
- 幂等以数据库唯一约束为准，应用层只做友好返回。

### 3.1 持久层

- **Spring Data JPA 负责写操作与单表 CRUD；MyBatis 负责复杂查询、统计与报表。**
- 同一张表不维护两套映射：JPA 实体放模块内 `entity`，MyBatis 只返回 DTO / VO，不另建 DO。JSON 列：JPA 用 `@JdbcTypeCode(SqlTypes.JSON)`，MyBatis 用 TypeHandler。
- 两者共用 Spring 数据源与事务管理器；跨表写必须在同一个 `@Transactional` 内。批量导入等场景允许 MyBatis 写入，但必须同一事务、可回滚并有测试；禁止用 MyBatis 绕过实体校验改写单条业务数据。
- Dao 接口放模块 `dao` 包、以 `Dao` 结尾；业务代码只依赖 Dao 接口，不直接使用 MyBatis Mapper 或 Spring Data Repository。JPA 适配器放 `dao/jpa`，MyBatis 适配器放 `dao/mybatis`，SQL 在 `server/src/main/resources/mapper/`。
- 写事务用 `@Transactional(rollbackFor = Exception.class)`，只读用 `@Transactional(readOnly = true)`，不留裸 `@Transactional`；锁、分区、索引与迁移细则见 [sql-profile.md](sql-profile.md)。

### 3.2 代码风格

- 注释、Javadoc、TSDoc 按 [comment-style.md](comment-style.md)；中文说明 what / why，不写过程性引用。Java 由 Checkstyle 约束，TS/TSX 与迁移 SQL 由 `scripts/check-comments.mjs` 约束。
- Java：`google-java-format` + Checkstyle；前端：Biome（提交前 `biome check --write`）。命名与包结构以 [docs/NAMING.md](docs/NAMING.md) 为准。
- 分层固定为 `controller` → `service`（接口） → `service.impl`（`*Impl`） → `dao`，逐层单向依赖：
  - Controller 只做参数校验、调用 Service 接口、组装 `ApiResponse`；**不得直接调用 `dao` / `repository`**。
  - Service 接口与实现分离：接口放模块 `service` 包，实现类放 `service.impl` 包，类名以 `Impl` 结尾。
  - 跨模块只依赖对方的 `service` 接口，不引用 `service.impl`、`dao`、`entity`；跨模块传递数据用 DTO / VO，传输对象分包与 `common` 结构见 [docs/NAMING.md](docs/NAMING.md)。
  - `common` 是横切基础设施，不强制 `service` / `service.impl` 双层，也不强制 `Impl` 后缀。

### 3.3 依赖

服务端预置白名单：

- Lombok（仅编译期注解处理，运行时无 Lombok 依赖）
- MapStruct（DTO 映射）
- Flyway（数据库迁移）
- Caffeine（本地缓存）
- springdoc-openapi（接口文档）
- Spring Boot AspectJ starter（仅用于 `@OperationLog` 操作日志切面）
- Spring AI（模型接入）
- Spring Data JPA、MyBatis 官方 starter
- Spring Security OAuth2 JOSE（仅用于 JWT 签发 / 校验，不引入资源服务器）
- easy-captcha（图形验证码图片生成）
- `io.github.open-spaced-repetition:fsrs:1.0.0`（FSRS-6 调度公式与记忆状态常量；MIT；优化器不随库提供，由 practice/optimizer 自研 SGD）

白名单外新增、替换或删除依赖，必须说明：解决什么问题、替代方案、维护状态、体积与漏洞影响，并取得确认。

### 3.4 环境与配置

- `local`：本机开发，使用本机 MySQL / Redis；允许文档化默认管理员口令（仅限本机，禁止复用）。`prod`：凭据缺失或仍为默认值时启动失败；密钥只来自环境变量或 secret。
- 配置优先级：环境变量 > `application-{profile}.yml` > `application.yml`。local 的数据库 / JWT / bootstrap 本机值统一放 `server/config/application-local.yml`（经 `spring.config.additional-location` 加载，不在 classpath）；不使用仓库根 `.env`；prod 只读真实环境变量 / secret，不读 `.env`。
- bootstrap 管理员：`prod` 未设置或仍为 `change-me-now` 时必须启动失败；忘记密码用一次性的 `reset-password-on-startup=true`，用完关闭。
- 启动、测试命令及本机 MySQL / Redis 前置见 [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md)。

### 3.5 前端

**学员端** `web/`（保持现有实现）：

- 数据请求与缓存：TanStack Query。全局 UI 状态：Zustand，只放主题、设置、会话；业务缓存交给 Query。
- 路由：TanStack Router；样式：Tailwind + shadcn/ui；校验：Zod。
- 请求失败要有重试与降级提示，不出现全屏 spinner 卡死。

**管理端**：独立应用 `admin/`，使用 Skyroc Admin 作为后台 UI / 工程骨架；独立依赖与构建，不 import `web/src` 业务代码。认证、接口信封、错误码、审计字段仍按现有后端契约（见 §3.6、§3.7 与 `docs/API.md`），不沿用模板的 mock 登录、持久化 token 或前端权限菜单。迁移完成前 `web/` 中的旧 `/admin` 路由保留，达到等价后下线；管理端不再并回主壳层。

管理端与学员端共用同一套双 token 契约：access token 只在内存，页面刷新或过期时用 refresh Cookie 静默换新，refresh 失效才回登录页。
新管理端若独立部署在子域，refresh Cookie 不设 `Domain` 属性（host-only），与学员端各自独立会话、各自登录；旧 `web/` 中的 `/admin` 路由在迁移完成前仍与学员端同源共享会话。

### 3.6 日志与异常

- 结构化日志（logstash JSON，字段含 `traceId`、脱敏 `userId`（格式 `u***56`，参考实现 `common/logging/LogMasking`）、`clientIp`、`module`、`action`、`durationMs`）仅在 prod 启用；local 控制台保持人类可读格式。
- 统一响应为 `common/api/ApiResponse<T>` + `ApiCode`：成功用 `success(...)`（`code=0`、`message="success"`），失败用 `fail(...)`；HTTP 状态码保留成功 / 失败类别；错误同样返回 `ApiResponse` 信封，不使用 `ProblemDetail`。详细契约见 `docs/API.md`。
- 需要审计的写接口标注 `@OperationLog(module, action)`，由 AOP 记录操作者、客户端 IP、结果与耗时；读接口默认不标。原因、对象等动态审计字段由业务方法通过 `OperationLogContext` 显式提供，切面不读取参数 / 请求体。
- 未知异常写入 `error_log`；业务异常、参数校验、404/405/415、越权与 CSRF 属于已知结果，不写异常表。未知异常统一 500 与通用文案，不把堆栈返回客户端。
- `error_log` 按月分区、默认保留 30 天，分区维护任务可重入；日志与异常表不得写入密码、token、完整译文。

### 3.7 安全边界

- [红线] `/api/admin/**` 服务端要求 `ROLE_ADMIN`；未认证返回 HTTP 401、无权限返回 HTTP 403（统一 `ApiResponse` 信封），不得用 HTTP 200 + 业务码冒充；前端隐藏不算权限。
- [红线] 公网部署前：管理员启用 2FA，并限制管理入口来源；具体方式（独立子域 / IP 白名单 / 两者组合）尚待产品确认，确认前不视为已满足。
- [红线] 认证采用双 token：access token 只存前端内存并仅以 `Authorization: Bearer` 发送，不使用黑名单兜底；refresh token 为不透明值，存 Spring Session JDBC，Cookie 为 HttpOnly + Secure + `Path=/api/auth`（SameSite 与有效期见下方策略参数），刷新时轮换 session id，登出 / 改密时吊销该用户全部 refresh 会话。
- [红线] `YILIAN_JWT_SECRET` 在 prod 只来自环境变量 / secret；local 在 `application-local.yml` 的 `yilian.security.jwt.secret` 使用 `local-dev-only` 开发值，禁止复用到其他环境。
- 以下为可经评审调整的策略参数，修改时同步更新 §3.7：access token 当前默认 15 分钟，可调范围 10–15 分钟，过期后由 refresh 换新、refresh 失效才要求重新登录；refresh Cookie `SameSite=Strict`；部署采用同源 `/api` 反向代理，学员端与管理端各自通过自己的源反代 `/api`，管理端可独立子域，不依赖跨站 Cookie；若改跨站部署，必须另行评审 CORS / Cookie 配置。

### 3.8 缓存

- 当前缓存：**Caffeine 本地缓存**用于验证码、题库元数据、Prompt 注册表等热点；Redis 当前用于限流计数；refresh 会话存 Spring Session JDBC。**Redis L2 业务缓存尚未接入**，引入前先写决策记录。
- 写操作先落库再删缓存；所有缓存必须可重建。
- Redis 不可用时回源数据库，主链路不阻塞。
- 答题原文、密钥、完整译文不进缓存。
- 以后启用 Redis 业务缓存时，键名统一 `yilian:{env}:{module}:{key}:{version}`，版本变化即失效。

## 4. 目录

```
yilian/
├─ AGENTS.md
├─ README.md
├─ sql-profile.md      # SQL 约定
├─ comment-style.md    # 注释规范
├─ docs/               # 需求、契约、命名、运维手册
├─ prototype/          # 原型，仅作参照，不直接当生产代码
├─ server/             # Spring Boot 后端（yilian-server）
├─ web/                # 学员端 React PWA（@yilian/web）
└─ admin/              # 管理端 Skyroc Admin 独立应用（规划 / 迁移中）
```

## 5. 工作方式

1. 先读 PRD 与相关现行文档；旧计划、旧评审不作依据。
2. **改行为先改文档**：先更新受影响的 PRD、API、DATA-MODEL 等，并在回复中列出文档变更；实现前取得用户确认。
3. 写代码前在回复中说明影响面：涉及哪些表、哪些接口、兼容性影响与验证方式。
4. 小步提交，单次改动能独立回滚；完成后更新验收清单与变更记录。

### 分支与提交

- **trunk-based**：只保留 `main`；需要实验时用短生命周期分支，合并后立即删除。
- 提交信息用 **Conventional Commits**：`feat:` / `fix:` / `docs:` / `refactor:` / `test:` / `chore:`，标题一行，正文可选。
- 不提交生成物、密钥、IDE 配置；提交前跑格式化与 lint。

## 6. 完成定义（DoD）

一个功能算完成，必须同时满足：

- [ ] 符合 PRD 中对应的验收标准
- [ ] 判分、SRS、权限、幂等有单元测试
- [ ] 对外 API 有接口级测试（真实 HTTP 或 MockMvc 切片），新增端点随切片交付；收口前维护并全量核对「端点 ↔ 接口级测试」覆盖矩阵（见 `docs/API.md`），缺失端点必须补齐或显式登记为已知缺口
- [ ] 登录 → 答题 → 批改主链路有集成测试
- [ ] 前端关键交互有手工验收清单；能自动化的用 Playwright
- [ ] 格式化与 lint 通过
- [ ] 无硬删除、无明文密钥、无越权路径
- [ ] 移动端键盘弹起不遮挡输入
- [ ] 失败路径有降级与提示
- [ ] 文档同步更新
- [ ] 演示数据可重置

## 7. 明确禁止

- 硬删题目、级联删答题记录
- 自动合并近似重复题目
- 静默 `skipWaiting`、静默丢弃离线答案
- 用 JWT + 黑名单冒充会话吊销
- 原地 UPDATE 覆盖历史分数或 Prompt
- 在没实测慢查询前上全文索引、向量库
- 为「专业感」引入 DDD 分层、事件溯源、服务网格
- 未经确认扩大范围（加模块、加依赖、加页面）

## 8. 文档索引

| 主题 | 文档 | 性质 |
|---|---|---|
| 产品需求与验收 | [docs/PRD.md](docs/PRD.md)、[docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | 现行 |
| 接口契约与端点测试矩阵 | [docs/API.md](docs/API.md) | 现行 |
| 数据模型与迁移 | [docs/DATA-MODEL.md](docs/DATA-MODEL.md) | 现行 |
| 命名、包结构与事务标注 | [docs/NAMING.md](docs/NAMING.md) | 现行 |
| SQL 约定 | [sql-profile.md](sql-profile.md) | 现行 |
| 注释规范 | [comment-style.md](comment-style.md) | 现行 |
| 环境启动与测试凭据 | [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md) | 现行 |
| 备份与恢复 | [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md) | 现行 |
| 教学法原始调研 | [docs/中译英刻意练习_调研结论.md](docs/中译英刻意练习_调研结论.md) | 参考 |

工作流产生的计划、PR、评审、复盘和证据属于任务过程资料，按 `.workflow-kit/AGENTS.md` 管理，不等同于项目级规范。

## 9. 给 AI 会话的指令

- 不要自作主张扩大范围；不确定先问。
- 不要重构与当前任务无关的代码。
- 新增依赖必须说明理由与替代方案，并取得确认（§3.3）。
- 保持「稿纸与朱笔」的视觉语言：暖白纸底、衬线正文、单一朱红强调、克制的动效。
- 涉及删除、权限、密钥、迁移时，按红线与确认规则先停下说明，取得用户对具体操作的确认后再执行。
- 修改本文件：AI 不得自行修改；用户（项目负责人）要求修改时，先列出拟改 diff、受影响条款与需同步的文档，待用户明确回复「确认修改 AGENTS.md」后再落盘，并在完成后说明变更内容。
- 用户要求与红线冲突时，按文首规则先停下说明，取得用户对具体条款的明确确认后才能执行。
AI 工作流约定见 .workflow-kit/AGENTS.md，每次会话必读
