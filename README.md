# 译练（Yilian）

> 面向中文母语者的**中译英刻意练习** PWA：一屏一句，语块填空或整句翻译，即时批改，错题复习。

[![CI](https://github.com/codejinxz/yilian/actions/workflows/ci.yml/badge.svg)](https://github.com/codejinxz/yilian/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Java 21 · Spring Boot 4.1 · React 19](https://img.shields.io/badge/stack-Java_21_%C2%B7_Spring_Boot_4.1_%C2%B7_React_19-8B1E1E)](docs/NAMING.md)

## 特性

### 面向学习者

- **三题定级**：首次打开即可测，可跳过，不贴等级标签（「先从哪档开始，N 题后自动校准」）
- **语块填空**：归一化判分、逐词下划线框、三级提示阶梯、改对才过、看答案记为学习中
- **服务端练习主链路**：登录用户拉题 / 判分 / 幂等提交 / SRS 排程 / 错题本 / 复习队列 / 今日；游客同页面走本地引擎，注册后本机记录自动并入账号（guest-upgrade，≤100 条/批）
- **FSRS 复习调度（M2.1）**：FSRS-6 排程，管理员优化器（`/api/admin/fsrs/optimize`）以 SGD 拟合个人记忆参数；练习取题支持指定句 / 错题 / 排除 / 考点筛选（D7）
- **积压降载**：到期超阈值只推 5 句，顺延可撤销、有理由
- **题目答疑 AI（017）**：练习页批注栏「问一问」，针对当前句的被动一问一答（非 AI 外教），回答必带免责标注；LLM 凭据双通道（027B 起）——环境变量 `YILIAN_LLM_*` 注入，或管理端「模型」页录入后 AES-256-GCM 加密入库（密文不回显、不进日志；**部署需设置主密钥环境变量 `YILIAN_SECRET_MASTER_KEY`，prod 缺失启动失败**）；022 起 provider 目录支持三协议、028 起答疑端点/模型/密钥在管理端全字段可编辑、保存即时生效；三态：未配置功能不存在（40400）/ 未开启（40304）/ 开启可用
- **AI 增强（024/025）**：模型复核——已判分提交追加 `grader=MODEL` 判分行（一人一次幂等回读、不覆盖首判、不影响复习排程、限流 5 次/分钟）；申诉两级裁决——提交即同步 LLM 初裁（不可用时占位不阻塞）+ 管理端人工终审，终审通过的可接受答案进判分 overlay（不物理改题目）；三条同步 LLM 链路失败全部固定文案降级，主链路不阻塞
- **统计**：连续天数、累计句数、14 天趋势、错误考点 Top5
- **离线**：断网续练、草稿自动保存、联网自动补交离线答卷
- **账号**：邀请码注册、双 token 认证（access 内存 15 分钟 + refresh 会话 JDBC）、改密、一次性重置密码、删除账号；登出/改密/降级吊销全部 refresh 会话

### 面向开发者

- **管理端（真实接口）**：顶栏「管理」进入（仅管理员，与主界面同一壳层，真实模式下覆盖运营核心域）——概览、用户与邀请码管理、题库/题目管理与批量操作、导入 preview→commit、操作日志与异常日志检索、FSRS 优化；025 起另有「申诉」页签（两级裁决终审）
- **防护**：登录与匿名读限流（429 带 Retry-After）、幂等以数据库唯一约束兜底、安全响应头（CSP/HSTS 等）、最后管理员锁、题库元数据 L1 缓存（击穿/穿透/雪崩三防护）
- **演示/预留态 · 模型页签**：统一模型配置状态卡已真实（019 AC-1，LLM 凭证状态 / 答疑启停 / 功能清单联动）；027B 起 provider API 密钥加密录入（写-only，只显尾号）；Prompt 登记随 V13 `prompt_versions` 注册表落地（ask/review/appeal 三链路系统提示按 ACTIVE 版本取用，缺行回退代码常量），034 起 Prompt 版本写路径/管理入口/激活换轨与黄金集回归门禁已建（Prompt 模板区块：登记候选版本/激活换轨，见 [docs/API.md](docs/API.md) §8.18）；用量落库随 V11 `llm_usage` 落地；**任务路由仍为 M3 预留示意**（演示/预留条目代码带 `TODO(mock)` 标记）
- **演示/预留态 · 深度批改（M3）**：整句模式当前仅本地要点覆盖粗判，不调模型

## 界面预览

截于本机真实运行实例（真实模式：Spring Boot 后端 + MySQL/Redis，1280×800 视口）。

**学习者**

| 今日启动台（今日进度 · 连续天数） | 练习页（题库下拉 · 提示阶梯 · 批注「问一问」） |
|---|---|
| ![今日启动台](docs/images/01-today.png) | ![练习页](docs/images/02-practice.png) |

| 复习队列（7 日到期日历） | 练习统计（14 天趋势 · 错误考点比例） |
|---|---|
| ![复习队列](docs/images/03-review.png) | ![练习统计](docs/images/04-stats.png) |

| 学习设置（账号 · 批改方式 · 外观） | |
|---|---|
| ![学习设置](docs/images/05-settings.png) | |

**管理端**（`/admin`，仅管理员）

| 运营概览（活跃趋势 · 模型成本估算） | 用户与邀请码（邀请码片 · 检索筛选） |
|---|---|
| ![运营概览](docs/images/06-admin-overview.png) | ![用户与邀请码](docs/images/07-admin-users.png) |

| 操作日志（关键字与操作/时间筛选） | |
|---|---|
| ![操作日志](docs/images/08-admin-audit.png) | |

## 快速开始

### 场景一 · 游客体验（演示模式，不需要后端与数据库）

```powershell
pnpm --dir web install
$env:VITE_USE_MOCK="true"; pnpm --dir web dev
```

打开 <http://localhost:5173> 即可练习：

- 游客不登录即可练，数据只存本机（IndexedDB，全链路零网络写请求），不上传
- 登录/注册后本机练习记录自动并入账号（guest-upgrade），失败可在设置页「同步本地记录到账号」重试；登录用户的练习/统计/复习由服务端承担，游客由本地引擎承担（同页面双模式）
- 页面已打开时断网可继续作答（本地队列 + 本地判分），联网后自动补交；整页离线冷启动暂不支持
- 快捷键：提交/下一句 `Ctrl/⌘ + Enter`，模式切换 `1 / 2`

### 场景二 · 本地开发（完整启动）

需要本机 MySQL 8 + Redis；前置工具与首次配置见 [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md)。

```powershell
# 后端（必须显式 local profile，凭据在 server/config/application-local.yml，
# 新机器先从 application-local.yml.example 复制并改本机 MySQL 口令）
cd server
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local" "-Dspring-boot.run.arguments=--spring.config.additional-location=optional:file:./config/"

# 前端（另开终端）
pnpm --dir web install
pnpm --dir web dev
```

- 后端 <http://localhost:8080> · 前端 <http://localhost:5173>
- local 管理员默认 `admin / change-me-now`（仅本机；prod 未设置环境变量或仍为默认值时**启动直接失败**，忘记密码用一次性 `reset-password-on-startup`，见 [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md) §3）
- 答疑/复核/申诉初裁三条 LLM 链路默认关闭：环境变量与管理端加密入库两路都未配置时功能不存在（前端无入口）；配置后在管理端「模型」页签开启/录入——密钥加密入库需先设置 `YILIAN_SECRET_MASTER_KEY`（prod 未设置或仍为占位值时启动直接失败）

### 场景三 · 跑测试与质量门禁

```powershell
.\server\mvnw.cmd test        # 后端全量：单测 + 真实 MySQL 集成测试（独立库 yilian_test，不用 Docker、不 skip）
pnpm --dir web test           # vitest
pnpm --dir web build          # 含 tsc --noEmit
pnpm --dir web biome:check    # 前端 lint
```

- **测试口令三层口径**（016 裁决，详见 [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md) §5）：本机缺省回落文档化 dev 默认值 `root / 123456`（即开即测，非机密）；开发者可用 `YILIAN_TEST_DB_*` 环境变量覆盖；CI 必须注入每次运行的随机口令。dev 默认值仅限本机，禁止复用到共享/生产环境。
- **黑盒套件**：`docs/analysis/api-test-015/blackbox-runner.py`（本机工作流资产，未入库）对 8080 真实后端跑 304 条全 API 用例；另有 JMeter 性能基线（015 波次，虚拟线程已因 P0 崩溃关闭）。
- **集成测试**：登录 → 拉题 → 提交 → 批改端到端主链路有真实 HTTP 集成测试（016 DoD）；后端另有 JaCoCo 覆盖率门禁（LINE ≥ 85 / BRANCH ≥ 65，报告在 `target/site/jacoco/`），前端 `pnpm --dir web test:coverage`。

CI（`.github/workflows/ci.yml`）在 push 与 PR 时自动执行后端测试与 google-java-format 校验、前端构建/测试与 biome 校验。

**黄金集 SOP：换模型 / 改 Prompt 前必跑（034）。** 黄金集是分层回归资产（`server/src/test/resources/golden/`）：grading 层 31 条**确定性**用例（精确对拍本地判分主链，CI 常跑）+ review/appeal/ask 三层 LLM 用例（25/26/12 条，**只锁结构与方向约束，不锁逐字文本**）。两步执行并把结果记入本次变更的收口记录：

**共享判分黄金集（双端单源）：`tests/golden/grading-shared.json` 同时被 Java `SharedGoldenGradingTest`（classpath）与前端 `web/src/lib/local-engine/__tests__/grading-shared.test.ts`（fs）读取；改共享用例 = 双端同时受影响，双端语义刻意不同的用例留在各自专有集、不复制进共享文件。**

1. grading 层（CI 已含，本地复跑确认）：`YILIAN_TEST_DB_NAME=yilian_test_034 ./mvnw.cmd test "-Dtest=GoldenGradingSetTest"`，期望尾行 `Tests run: 31, Failures: 0, Errors: 0`——任何一条红=本地判分语义漂移，先修再上线。
2. LLM 三层（真实网关可达）：`YILIAN_TEST_DB_NAME=yilian_test_034 ./mvnw.cmd test "-Dtest=GoldenLlmSetTest" "-Dgolden.enabled=true"`，期望尾行 `Tests run: 63, Failures: 0, Errors: 0`。未加 `-Dgolden.enabled=true` 或网关不可达时整套件按 Assumptions 跳过（`Tests run: 0`），**跳过 ≠ 通过**，结果必须实际跑出数字才算数。strict JSON 契约为双执行点（系统提示声明 + 用户消息末尾指令块强制），解析失败按用例 id 归因后走修复方向而非放宽断言。

结果记录位置：变更收口记录写明各层「通过条数 / 总条数 / 失败用例 id / 网关与模型名快照」。

## 架构

| 层 | 技术 |
|---|---|
| 前端 | React 19 · TypeScript 5.9 · Vite 7 · TanStack Router / Query · Zustand · Tailwind 4 + shadcn/ui · Zod · Biome · Vitest |
| 后端 | Spring Boot 4.1.2 · Java 21 · Spring Data JPA + MyBatis · Flyway · Spring Security OAuth2 JOSE（JWT）· Spring AI · springdoc-openapi · Lombok · MapStruct |
| 存储与中间件 | MySQL 8（全 UTC 存储）· Redis（L2 缓存 + 限流计数）· Caffeine（L1 缓存）· Spring Session JDBC（refresh 会话） |

```
web/src/  （@yilian/web，React PWA）
├─ app/            # TanStack Router（壳层布局、定级门、管理门）
├─ features/       # 按领域分目录（today/practice/review/stats/settings/placement/admin/...）
├─ lib/
│  ├─ api.ts       # 请求分发：mock → 本地引擎 → 真实后端（三层适配，LOCAL_ROUTE_GROUPS 一处切换）
│  ├─ local-engine/ # 本地练习引擎（判分/SRS/统计/离线队列，IndexedDB 持久化）
│  └─ schemas/     # Zod 契约（与 docs/API.md 对齐）
└─ mocks/          # 演示数据层（VITE_USE_MOCK 控制）

server/src/main/java/io/github/codejinxz/yilian/  （yilian-server，Spring Boot 4.1 + Java 21）
├─ auth/ content/ practice/ system/ upload/ admin/  # 业务模块（controller → service → dao）
└─ common/          # ApiResponse 信封、双 token 安全、审计 AOP、限流、幂等、缓存、error_log
```

数据访问三层适配是核心设计：mock（演示）/ 本地引擎（游客与离线）/ 服务端共用同一套页面与 Zod 契约，切换只改 `lib/api.ts` 的 `LOCAL_ROUTE_GROUPS` 开关。持久层 Spring Data JPA 负责写与单表 CRUD，MyBatis 负责复杂查询与统计；判分 append-only，答题记录绑定判分版本。

## 里程碑

截至 2026-11-21，010–050 批全部收口；进行中批次见 [docs/GAP-ANALYSIS.md](docs/GAP-ANALYSIS.md)「当前状态」。最近批次：

| 计划 | 内容 | 状态 |
|---|---|---|
| 047 | P1-07 UI 打磨 · 用户侧五项（G10/D13/D15/S5/S8，纯前端） | ✅ 已收口（2026-11-21） |
| 048 | P1-07 UI 打磨 · 全局/管理侧五项（G9/D9/D11/S6/D3，纯前端） | ✅ 已收口（2026-11-21） |
| 049 | P1-03 管理端查看答题原文端点（API §8.7）+ 审计载体 | ✅ 已收口（2026-11-21） |
| 050 | 管理端用户练习记录列表端点（GET /api/admin/users/{userId}/attempts）+ 049 原文入口接线 | ✅ 已收口（2026-11-21） |

完整里程碑表（010–050 全行）见 [docs/MILESTONES.md](docs/MILESTONES.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [AGENTS.md](AGENTS.md) | 项目契约：规范、完成定义、禁止事项（先读） |
| [docs/PRD.md](docs/PRD.md) | 产品需求与验收标准 |
| [docs/API.md](docs/API.md) | 接口契约 + §10 实现状态矩阵 |
| [docs/DATA-MODEL.md](docs/DATA-MODEL.md) | 数据模型与迁移约定 |
| [docs/RESEARCH.md](docs/RESEARCH.md) | 设计决策（教学法/架构取舍） |
| [docs/GAP-ANALYSIS.md](docs/GAP-ANALYSIS.md) | 待办与优先级、当前状态 |
| [docs/MILESTONES.md](docs/MILESTONES.md) | 里程碑表（010–050 全行） |

| [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md) | 新机从零启动手册（含测试口令三层口径） |
| [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md) | 备份与恢复 runbook（快照/恢复/PITR/迁移前快照 SOP/季度演练） |
| [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) | 验收与手工检查清单 |
| [docs/NAMING.md](docs/NAMING.md) | 命名与工程结构 |
| [docs/WORKFLOW-PROMPTS.md](docs/WORKFLOW-PROMPTS.md) | 六阶段流程与门禁 |
| [docs/练习主链路_切片设计.md](docs/练习主链路_切片设计.md) | 练习主链路切片历史执行稿（波次一~四已收口） |
| [docs/中译英刻意练习_调研结论.md](docs/中译英刻意练习_调研结论.md) | 教学法原始调研 |
| [docs/analysis/arch-review-20261104.md](docs/analysis/arch-review-20261104.md) | 架构评审（2026-11-04；本机分析资产，未入库） |
| [CHANGELOG.md](CHANGELOG.md) | 面向使用者的变更摘要 |

计划全文在 `docs/plans/`（本机工作流资产，未入库）。

## 已知限制

- 深度批改（M3）未接入：整句模式仅本地要点覆盖粗判；任务路由仍为预留示意（模型配置状态中心、Prompt 注册表、用量落库、黄金集回归均已落地）
- 管理员 2FA（TOTP）已实现；公网部署前须实际启用并限制管理入口来源（前置语义保留，见 [AGENTS.md](AGENTS.md) §3.7）
- 外部评审 P2/P3 backlog 尚未消化完（登记于 `docs/analysis/review-p2-backlog.md`，本机资产）
- PWA 离线增强（更新提示、iOS 存储持久化）在 P1 队列

## 常见问题

**为什么游客不用注册？** 产品原则「本地优先」：游客数据只存本机，注册是为了跨设备与长期留存；注册/登录时通过 guest-upgrade 把本机记录自动迁入账号（已实现）。

**定级为什么没有等级标签？** 产品红线：只给起点与「N 题后自动校准」，避免标签焦虑。

**答疑 AI 会拿我的译文去训练吗？** 不会。答疑上下文只含题目中文、考点与本人最近批注，不含参考译文；模型调用仅本次批改/答疑有效，不用于训练（见 [docs/API.md](docs/API.md) §6.12）。

**JSON 日志在哪里？** 仅 prod 输出结构化 JSON（含 `traceId`、脱敏 `userId`，供采集器解析）；local 控制台是人类可读格式。

**答题记录可以改吗？** 判分 append-only：`attempts` 绑定 normalizer / rubric / prompt / model 版本，改判写新记录，不原地覆盖。

## 贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全类问题见 [SECURITY.md](SECURITY.md)。

## 许可证

[MIT](LICENSE)

