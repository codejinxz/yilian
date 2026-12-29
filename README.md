# 译练（Yilian）

> 面向中文母语者的**中译英刻意练习** PWA：一屏一句，语块填空或整句翻译，即时批改，错题复习。

[![CI](https://github.com/codejinxz/yilian/actions/workflows/ci.yml/badge.svg)](https://github.com/codejinxz/yilian/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Java 25 · Spring Boot 4.1 · React 19](https://img.shields.io/badge/stack-Java_25_%C2%B7_Spring_Boot_4.1_%C2%B7_React_19-8B1E1E)](docs/NAMING.md)

## 项目定位

译练把「中译英」拆成一屏一句的刻意练习：先做题，再按考点批改，答错必须改对或明确看答案，配合 FSRS 间隔复习巩固。项目坚持本地优先：能本地判定的不调模型，模型只做增强，失败必须降级；游客无需注册即可在本机练习，登录后数据同步到账号。

仓库包含三个端与一份后端契约：

- `server/`：Spring Boot 后端（账号认证、题库内容、练习与判分、FSRS、AI 增强、管理端接口与审计）
- `web/`：学员端 React PWA（独立依赖与构建）
- `admin/`：独立管理端应用，基于 Skyroc Admin 精简模板与 Ant Design 6（独立依赖与构建，不引用 `web/src`）

## 核心能力

### 学员端（`web/`）

- **三题定级**：首次打开可完成三题定级，也可跳过；只说明从哪档开始与自动校准，不贴等级标签。
- **一屏一句两种练法**：语块填空（逐词下划线词框、三级提示阶梯）与整句翻译（本地要点覆盖判分）；答错必须重打参考译文或显式「看答案，记为学习中」。
- **批改可解释、可申诉**：每条批注带考点标签；「不认同」可立即排除该条错题；「申诉」等待人工终审；登录用户可对已判分提交发起模型复核（追加判分记录，不覆盖首判、不影响 FSRS 排程）。
- **题目答疑**：练习页批注栏「问一问」针对当前句做被动一问一答，不判分、不改批注、不进入学习闭环，回答带免责标注；模型未配置时入口不存在，未开启时拒绝请求，失败固定文案降级。
- **FSRS-6 复习**：按记忆状态排程；到期积压超过阈值时只推送最紧急的若干题，其余可顺延（可见、可撤销、有理由）；复习队列提供到期筛选、重练与重置。
- **错题本与统计**：错题列表、错误考点回顾、连续天数、累计句数、14 天趋势、最近记录；今日启动台一屏进入第一题。
- **游客与离线**：游客由前端本地引擎承担练习/复习/统计（IndexedDB 持久化，全链路零网络写请求）；注册或登录后可将本机练习记录批量迁入账号（每批最多 100 条，失败保留本地，可手动重试）。页面已打开时断网可继续作答，联网后自动补交离线队列。
- **账号与安全**：邀请码注册（生产默认强制邀请码，本地可配置）、双 token 会话（access token 仅存内存 + HttpOnly refresh Cookie）、图形验证码、TOTP 两步验证（密钥与恢复码只展示一次，恢复码一次性）、本人数据导出、自助删号（30 天冷静期后匿名化）；后端同时提供改密接口，改密后吊销该用户全部 refresh 会话。
- **设置与外观**：批改方式与仅本地偏好、每日目标、评分标准、提醒、时区、纸面/夜读主题、快捷键、检查更新、本地数据导出；移动端底部页签与键盘避让。
- **PWA**：生产构建注册 Service Worker（不缓存 API、更新需用户确认，不静默刷新）。

### 管理端（`admin/`）

独立应用，默认首页 `/overview`，通过同源 `/api` 与后端通信；访问 `/api/admin/**` 由服务端强制要求 `ROLE_ADMIN`，前端只做界面分流。登录使用真实接口：图形验证码、密码、必要时 TOTP 第二步；access token 只存内存，刷新页面通过 refresh Cookie 静默续签，非 GET 请求带 CSRF 令牌。

| 路由 | 页面 | 主要能力 |
|---|---|---|
| `/overview` | 概览 | 用户总数、今日活跃、累计答题、模型成本估算，近 7 天活跃、待处理、最近活动与权限边界 |
| `/users` | 用户 | 用户检索与筛选、详情抽屉（账号与练习记录）、角色/启停（需理由）、重置密码（一次性临时口令）、重置两步验证、单用户数据导出、查看作答原文（必须选原因并写审计）、软删用户、邀请码管理 |
| `/banks` | 题库 | 题库新建/编辑/启停/软删、抽屉内题目管理、导入 preview → commit/rollback 批次管理；难度配置为本地演示区（刷新恢复，不调用接口） |
| `/sentences` | 题目 | 跨题库筛选分页、批量停用/启用/移动/移入回收站、回收站恢复、行内状态与难度编辑 |
| `/appeals` | 申诉 | 查看申诉与 AI 初裁意见（不可用时显示占位）、人工终审（理由必填并写审计）；通过后该写法进入可接受答案 overlay，驳回不改题目 |
| `/models` | 模型 | 答疑 LLM 总开关与配置、Provider 目录（三种协议、多 provider 激活切换、API 密钥写-only 加密入库或环境变量）、Prompt 版本登记与激活、本月用量与预算护栏；AI 功能清单与任务路由为只读规划展示 |
| `/generation` | 出题 | 出题需求与 Prompt 预览、粘贴 AI 返回 JSON 校验并导入、最近导入批次与回滚；「用当前模型生成」只填入固定示例并明确标注不调用模型 |
| `/errors` | 异常 | 未知异常日志检索（关键字、模块、时间范围）、分页与详情（traceId、模块、消息、堆栈） |
| `/ops` | 运维 | refresh 会话分页与吊销（需理由）、限流计数投影；备份恢复与判分版本为明确标注的静态演示区 |
| `/audit-logs` | 操作日志 | 操作日志按关键字、模块、时间范围检索与分页 |

管理端边界：

- 不提供 FSRS 管理界面；后端提供 FSRS 参数优化与启用接口，但管理端未做对应页面。
- 出题页示例生成不调用真实模型；题库难度配置、运维页备份与判分版本为显式标注的演示区，不改真实数据。
- 不沿用模板的前端权限菜单与 mock 登录，不写死凭据、不关闭验证码或两步验证。
- 旧 `web/` 中的 `/admin` 路由与旧管理端实现已删除，学员端只保留学员功能。

### 服务端（`server/`）

- **认证与账号**：双 token、refresh 会话轮换与吊销、CSRF、图形验证码、邀请码注册、TOTP 2FA、改密、本人数据导出、自助删号与到期匿名化。
- **内容与导入**：公开/私有题库与题目只读接口，管理端题库/题目维护、文件导入 preview → commit/rollback、指纹去重与行级错误预览、AI 出题 JSON 导入。
- **练习与判分**：服务端复核本地判分、幂等提交（数据库唯一约束兜底）、错题/申诉/不认同、FSRS-6 排程与复习队列、积压降载与顺延、今日与统计接口、游客记录迁入。
- **AI 增强**：题目答疑、已判分提交复核、申诉初裁；OpenAI Chat / OpenAI Responses / Anthropic Messages 三种协议 provider 目录；Prompt 版本注册表；API 密钥经 AES-256-GCM 加密入库（主密钥只来自环境变量）；月度预算护栏与用量记录；失败固定文案降级，主链路不阻塞。
- **安全与审计**：统一 `ApiResponse` 信封、`@OperationLog` 操作日志切面、未知异常写入按月分区 `error_log`、限流（Redis 计数，失败放行）、安全响应头、最后管理员保护、敏感字段脱敏。

## 界面预览

以下为学员端真实运行界面（1280×800 视口）。

| 今日启动台（今日进度 · 连续天数） | 练习页（题库下拉 · 提示阶梯 · 批注「问一问」） |
|---|---|
| ![今日启动台](docs/images/01-today.png) | ![练习页](docs/images/02-practice.png) |

| 复习队列（7 日到期日历） | 练习统计（14 天趋势 · 错误考点比例） |
|---|---|
| ![复习队列](docs/images/03-review.png) | ![练习统计](docs/images/04-stats.png) |

| 学习设置（账号 · 批改方式 · 外观） | |
|---|---|
| ![学习设置](docs/images/05-settings.png) | |

管理端为独立应用，启动后访问 <http://127.0.0.1:9527> 查看。

## 技术栈

| 端 | 技术 |
|---|---|
| 学员端 | React 19 · TypeScript 5.9 · Vite 7 · TanStack Router / Query · Zustand · Tailwind CSS 4 · Zod · Biome · Vitest |
| 管理端 | React 19 · TypeScript 7 · Vite 8 · TanStack Router 1.140 / Query · Ant Design 6 · Jotai · UnoCSS · Zod · oxlint · Vitest · Skyroc Admin 精简模板（MIT） |
| 后端 | Spring Boot 4.1.2 · Java 25 · Spring Data JPA + MyBatis · Flyway · Spring Security + OAuth2 JOSE · Spring Session JDBC · Spring AI · springdoc-openapi · Caffeine · Redis · easy-captcha · FSRS 库 |
| 存储 | MySQL 8（UTC `DATETIME(6)`）+ Redis（限流计数）+ Caffeine（本地缓存）+ Spring Session JDBC（refresh 会话）+ 浏览器 IndexedDB（游客本地引擎） |

## 仓库结构

```
yilian/
├─ AGENTS.md                 # 项目契约（先读）
├─ README.md
├─ CHANGELOG.md              # 当前能力与版本摘要
├─ CONTRIBUTING.md
├─ SECURITY.md
├─ sql-profile.md            # SQL 约定
├─ comment-style.md          # 注释规范
├─ docs/                     # 需求、接口、数据模型、启动、验收、合规等
├─ prototype/                # 原型，仅作参照
├─ scripts/                  # 注释检查与备份恢复脚本
├─ tests/
│  ├─ golden/                # 双端共享判分黄金集
│  └─ blackbox/              # 黑盒 API 功能套件
├─ server/                   # Spring Boot 后端
├─ web/                      # 学员端 React PWA
└─ admin/                    # 独立管理端应用
```

```
web/src/  （@yilian/web）
├─ App.tsx / main.tsx
├─ components/               # 公共组件与 shadcn 风格 UI 基础件
├─ features/                 # today / practice / review / stats / settings / placement / auth / uploads
├─ hooks/                    # 在线状态、键盘避让、快捷键等
├─ layouts/                  # 应用壳层、顶栏/页签/命令面板
├─ lib/
│  ├─ api.ts                 # 请求分发：mock / 游客本地引擎 / 真实后端（LOCAL_ROUTE_GROUPS 一处切换）
│  ├─ local-engine/          # 本地练习引擎（判分、SRS、统计、离线队列，IndexedDB 持久化）
│  └─ schemas/               # 公共 Zod 契约
├─ mocks/                    # 演示数据层（VITE_USE_MOCK 控制）
├─ router/                   # TanStack Router 路由表与登录态探针
├─ store/                    # Zustand 会话与设置状态
└─ utils/                    # 格式化、日期与样式工具
```

```
server/src/main/java/io/github/codejinxz/yilian/  （yilian-server）
├─ common/                   # ApiResponse、鉴权与会话、限流、幂等、审计/异常日志、缓存、存储
└─ modules/                  # 业务模块（controller → service 接口 → service.impl → dao）
   ├─ admin/                 # 管理端：用户、审计/异常、总览、邀请码、生成导入、运维
   ├─ auth/                  # 登录、注册、刷新、验证码、JWT、TOTP、账号设置
   ├─ content/               # 题库与句子、导入编排
   ├─ practice/              # 答题、判分、FSRS、申诉、答疑、模型接入、预算与优化器
   ├─ system/                # 账号、设置、邀请码、bootstrap 管理员、匿名化任务
   └─ upload/                # 通用上传/导入批次基础设施
```

```
admin/src/  （@yilian/admin）
├─ framework/                # Skyroc 运行时（MIT 第三方代码，含 LICENSE）
├─ features/                 # auth / admin-shared / 10 个管理域 / antd / router / menus / effects
├─ pages/                    # 文件路由：(auth)/login、(admin)/<10 页>、(errors)
├─ service/                  # 请求层、错误信封与服务端 schema（独立维护，不引用 web/src）
├─ test/                     # 测试基础设施与结构/主题守卫
└─ theme.ts                  # 「稿纸与朱笔」色板与字体栈
```

数据访问约定：Spring Data JPA 负责写操作与单表 CRUD，MyBatis 负责复杂查询与统计；判分 append-only，答题记录绑定 normalizer / rubric / prompt / model 版本。

## 快速开始

前置工具：JDK 25、Node.js 24、pnpm 12（通过 Corepack 调用 `corepack pnpm`）、MySQL 8、Redis。首次配置与本机服务检查见 [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md)。

### 场景一 · 游客体验（演示模式，不需要后端与数据库）

```powershell
cd web
corepack pnpm install --frozen-lockfile
$env:VITE_USE_MOCK="true"; corepack pnpm dev
```

打开 <http://localhost:5173> 即可练习：

- 游客数据只存本机 IndexedDB，不上传
- 断网后当前页面仍可作答，联网后自动补交离线队列；整页离线冷启动暂不支持
- 快捷键：提交/下一句 `Ctrl/⌘ + Enter`，模式切换 `1 / 2`

### 场景二 · 本地完整启动（后端 + 学员端 + 管理端）

需要本机 MySQL 8 与 Redis。首次启动先复制本地配置模板并把数据库口令改成本机值：

```powershell
Copy-Item server/config/application-local.yml.example server/config/application-local.yml
```

启动后端（必须显式 `local` profile，并通过 `additional-location` 加载本地配置）：

```powershell
cd server
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local" "-Dspring-boot.run.arguments=--spring.config.additional-location=optional:file:./config/"
```

另开终端启动学员端：

```powershell
cd web
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

再开终端启动管理端：

```powershell
cd admin
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

- 后端 <http://localhost:8080> · 学员端 <http://localhost:5173> · 管理端 <http://127.0.0.1:9527>
- 健康检查：`GET /actuator/health`
- 管理端开发服务器把同源 `/api` 与 `/actuator` 代理到本机 `8080`；生产态由同源反向代理转发 `/api`
- local 管理员默认 `admin / change-me-now`（仅本机；prod 未设置环境变量或仍为默认值时启动失败；忘记密码用一次性 `reset-password-on-startup`，见 [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md)）
- 管理端登录：图形验证码 + 密码；已开启 TOTP 的账号需第二步验证码或恢复码；登录后默认进入 `/overview`
- 旧 `web/` 的 `/admin` 路由已删除，管理功能只在 `admin/` 提供
- 题目答疑 / 模型复核 / 申诉初裁默认关闭：未配置凭据时功能不存在；可在管理端「模型」页配置 provider（API 密钥写-only，AES-256-GCM 加密入库）或使用 `YILIAN_LLM_*` 环境变量。加密入库需设置主密钥环境变量 `YILIAN_SECRET_MASTER_KEY`（prod 缺失或仍为占位值时启动失败）

### 场景三 · 测试与质量门禁

```powershell
# 后端（本机 MySQL 已运行；测试使用独立库 yilian_test，不读写开发库 yilian）
.\server\mvnw.cmd test
.\server\mvnw.cmd fmt:check

# 学员端
cd web
corepack pnpm install --frozen-lockfile
corepack pnpm test
corepack pnpm build
corepack pnpm biome:check
corepack pnpm check:comments

# 管理端
cd admin
corepack pnpm install --frozen-lockfile
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm build
```

- 后端 `mvn test` 连接真实 MySQL 测试库，数据源与口令口径见 [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md)；`fmt:check` 校验 google-java-format，Checkstyle 随 `mvn test` 的 validate 阶段执行
- 测试条数、覆盖率与耗时以命令实际输出为准；CI（`.github/workflows/ci.yml`）在 push 与 PR 时运行后端测试与格式校验、学员端构建/测试/注释检查/Biome 检查
- 黑盒 API 套件位于 `tests/blackbox/`，对真实运行的后端发起 HTTP 请求，运行方式见 [tests/blackbox/README.md](tests/blackbox/README.md)
- 共享判分黄金集 `tests/golden/grading-shared.json` 同时被 Java `SharedGoldenGradingTest` 与学员端 `web/src/lib/local-engine/__tests__/grading-shared.test.ts` 读取；修改共享用例会同时影响双端，双端语义有差异的用例留在各自专有集
- 确定性判分回归：`.\server\mvnw.cmd test "-Dtest=GoldenGradingSetTest"`（CI 已含）
- LLM 三层回归（真实网关可达时）：`.\server\mvnw.cmd test "-Dtest=GoldenLlmSetTest" "-Dgolden.enabled=true"`；未开启 `golden.enabled` 或网关不可达时套件整体跳过，跳过不等于通过

## 文档索引

| 文档 | 内容 |
|---|---|
| [AGENTS.md](AGENTS.md) | 项目契约：红线、架构约定、完成定义、禁止事项（先读） |
| [docs/PRD.md](docs/PRD.md) | 产品需求与验收标准 |
| [docs/API.md](docs/API.md) | 接口契约与端点测试矩阵 |
| [docs/DATA-MODEL.md](docs/DATA-MODEL.md) | 数据模型与迁移约定 |
| [docs/NAMING.md](docs/NAMING.md) | 命名与工程结构 |
| [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md) | 新机从零启动手册（含测试口令口径） |
| [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md) | 备份与恢复 runbook |
| [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | 当前验收与手工检查清单 |
| [admin/README.md](admin/README.md) | 管理端来源、命令、契约与边界 |
| [sql-profile.md](sql-profile.md) | SQL 设计约定 |
| [comment-style.md](comment-style.md) | 注释规范 |
| [docs/中译英刻意练习_调研结论.md](docs/中译英刻意练习_调研结论.md) | 教学法原始调研 |
| [CHANGELOG.md](CHANGELOG.md) | 当前能力与版本摘要 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 贡献流程与本地验证 |
| [SECURITY.md](SECURITY.md) | 安全策略与漏洞报告 |

合规文本位于 `docs/compliance/`。

## 已知限制

- 整句翻译（`FREE`）目前以本地要点覆盖粗判，不调用模型做深度批改；模型仅用于题目答疑、已判分提交的模型复核与申诉初裁。
- 设置页的「批改方式」与「仅本地批改」当前只保存偏好，所有判分仍为本地判分。
- 管理端不提供 FSRS 管理界面；后端提供 FSRS 参数优化与启用接口。
- 出题页「用当前模型生成」只填入固定示例，不调用真实模型；题库页难度配置、运维页备份与判分版本为明确标注的本地演示区。
- 页面已打开时断网可续练并自动补交；整页离线冷启动尚不支持。
- 答题记录与判分只增不改，当前未启用自动清理。
- 管理员 TOTP 两步验证已实现；公网部署前须实际启用管理员 2FA 并限制管理入口来源（见 [AGENTS.md](AGENTS.md) §3.7）。
- 管理端与后端按单机部署设计，不引入消息队列、K8s 或多副本。

## 常见问题

**为什么游客不用注册？** 产品原则「本地优先」：游客数据只存本机，注册用于跨设备与长期留存；注册或登录时可将本机记录自动迁入账号，失败会保留本地并可在设置页重试。

**定级为什么没有等级标签？** 产品红线：只给起点档位与自动校准，避免标签焦虑。

**答疑 AI 会拿我的译文去训练吗？** 不会。答疑上下文只含题目中文、考点与本人最近批注，不向模型提供参考译文；模型调用仅本次有效，不用于训练。模型复核为了重新判分则会发送题目、参考译文、本人提交与本地批注。

**JSON 日志在哪里？** 仅 prod 输出结构化 JSON（含 `traceId`、脱敏 `userId` 等字段）；local 控制台保持人类可读格式。

**答题记录可以改吗？** 判分 append-only：`attempts` 绑定 normalizer / rubric / prompt / model 版本，改判写新记录（如模型复核追加 `grader=MODEL` 判分行），不原地覆盖。

## 贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全类问题见 [SECURITY.md](SECURITY.md)。

## 许可证

[MIT](LICENSE)
