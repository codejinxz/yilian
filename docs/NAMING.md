# 命名与工程结构

## 产品名

**译练**，英文标识 `yilian`。中文名用于产品与传播，`yilian` 只作仓库、包、命名空间等技术标识，不做海外消费品牌。

## 坐标

| 项 | 值 |
|---|---|
| Maven groupId | `io.github.codejinxz` |
| Maven artifactId | `yilian-server` |
| Java 根包 | `io.github.codejinxz.yilian` |
| 启动类 | `io.github.codejinxz.yilian.YilianApplication` |
| 配置前缀 | `yilian.*` |
| 学员端包名 | `@yilian/web`（private） |
| 管理端包名 | `@yilian/admin`（private） |
| 仓库 | `github.com/codejinxz/yilian` |

groupId 走 GitHub 验证路径，不需要自购域名；以后发布到 Maven Central 时按 GitHub 流程验证 `io.github.codejinxz` 即可。

## 仓库

单 monorepo，不拆双仓库：

```
yilian/
├─ AGENTS.md
├─ README.md
├─ comment-style.md
├─ sql-profile.md
├─ docs/
├─ prototype/
├─ scripts/            # 快照 / 恢复 / 演练清理 / 注释检查
├─ tests/              # 黑盒 API 套件、共享判分黄金集
├─ server/             # yilian-server（Spring Boot）
├─ web/                # @yilian/web（学员端 PWA）
└─ admin/              # @yilian/admin（独立管理端）
```

## 后端

```xml
<groupId>io.github.codejinxz</groupId>
<artifactId>yilian-server</artifactId>
<name>yilian-server</name>
```

```java
package io.github.codejinxz.yilian;

@SpringBootApplication
public class YilianApplication { ... }
```

```yaml
yilian:
  bootstrap-admin:
    enabled: true
```

### 包结构

按功能分包，单模块；业务模块统一收在 `modules/` 下，实体放在各自模块内，根级不设 `entity`。

```
io.github.codejinxz.yilian
├─ YilianApplication            # 启动类；根包下只有这一个类
├─ common/                      # 横切基础设施，不参与跨模块规则
│  ├─ api/                      # ApiResponse、ApiCode、PageResponse、全局异常
│  ├─ config/                   # 缓存、MyBatis、时间、OpenAPI 等通用配置
│  ├─ dao/                      # 技术 SQL 的 Dao 约定；dao/mybatis 为 Mapper（日志/幂等/分区维护）
│  ├─ idempotency/              # @Idempotent + 唯一键幂等
│  ├─ logging/                  # 结构化日志、@OperationLog 切面、admin_audit_log/error_log 记录、脱敏、分区维护
│  ├─ ratelimit/                # @RateLimit + Redis 滑动窗口
│  ├─ security/                 # 过滤器、JWT、密文、CSRF、会话安全
│  ├─ session/                  # refresh 会话守卫
│  ├─ storage/                  # ObjectStorage 与 LOCAL/云 OSS SPI
│  └─ util/                     # 纯函数工具：字符串、时间、ID、密码、用户名、Web
└─ modules/                     # 业务模块；新增业务域一律加在这里，不回到根级
   ├─ admin/                    # 管理端：用户、审计与异常日志、总览、邀请码、生成导入、运维
   │  ├─ controller
   │  ├─ dao                    # Dao 接口；dao/mybatis 为 MyBatis 适配器（查询/写入）与行对象
   │  └─ service                # 接口；service/impl 实现，service/dto 请求与命令，service/vo 响应与视图
   ├─ auth/                     # 认证：登录、注册、刷新、验证码、JWT、TOTP、账号设置
   │  ├─ controller
   │  ├─ dto                    # 请求/命令对象
   │  ├─ service                # 接口；service/impl 实现类
   │  └─ vo                     # 对客户端的响应/视图对象
   ├─ content/                  # 题库与句子：只读查询、管理、导入编排
   │  ├─ controller
   │  ├─ dao                    # Dao 接口；dao/jpa 与 dao/mybatis 适配器
   │  ├─ entity
   │  └─ service                # 接口；service/impl 实现（含缓存辅助组件），service/dto、service/vo
   ├─ practice/                 # 答题、判分、SRS、复习、申诉、答疑、模型接入与预算
   │  ├─ controller
   │  ├─ dao                    # Dao 接口；dao/jpa 与 dao/mybatis 适配器
   │  ├─ entity
   │  ├─ grading                # 规则判分与答案规范化
   │  ├─ llm                    # 供应商客户端、注册表、密钥加密、成本计算与预算护栏
   │  ├─ optimizer              # FSRS 参数优化
   │  ├─ scheduler              # FSRS 排程参数
   │  └─ service                # 接口；service/impl 实现，service/dto、service/vo
   ├─ system/                   # 用户与系统基础设施：账号、设置、邀请码、bootstrap 管理员
   │  ├─ bootstrap              # bootstrap 管理员启动钩子与配置
   │  ├─ dao                    # Dao 接口；dao/jpa 为 JpaRepository 与 Jpa*Dao 适配器
   │  ├─ entity
   │  ├─ job                    # 账号匿名化等定时任务
   │  └─ service                # 接口；service/impl 实现，service/dto 跨模块传输，service/vo 响应
   └─ upload/                   # 通用上传/导入：文件上传、批次预览/提交/回滚、批次状态
      ├─ api                    # 模块级异常出口
      ├─ config                 # multipart/异步专用配置
      ├─ controller
      ├─ dao                    # Dao 接口；dao/jpa 与 dao/mybatis 适配器
      ├─ dto
      ├─ entity
      ├─ exception              # 模块业务异常
      ├─ scheduler              # 批次对账任务
      ├─ service                # 接口；service/impl 实现类
      ├─ support                # 策略/流读取等无状态支撑
      └─ validation             # 行校验 SPI
```

约束：

- `common` 只放跨模块基础设施，业务逻辑回各自模块；`common` 不强制 `service`/`service.impl` 双层，避免为无替换价值的实现制造 `Impl` 样板。
- 业务模块一律位于 `io.github.codejinxz.yilian.modules.<域>`；根包下除启动类外不直接放类。该约束由 `LayeringArchTest` 的结构规则守住，新增业务包回到根级会测试失败。
- 模块内分层固定 `controller` → `service`（接口） → `service.impl`（`*Impl`） → `dao`；启动钩子放 `bootstrap`，模块异常放 `exception`，DAO 适配器放 `dao/jpa`、`dao/mybatis`。
- Controller 不得直接调用 Dao/Repository；跨模块只调 `service` 接口，传递 DTO / VO。
- `common` 组件只有在类数 >10 且跨 ≥4 种角色时才拆 `annotation`/`aspect`/`filter` 子包；`logging` 当前保持单包，新增注解/过滤器时可再拆子包。
- 新增业务域模块必须先更新本文件与 AGENTS，不得以临时目录绕过约定。
- `upload` 是通用上传/导入基础设施；具体导入业务保留 `ImportBatch*` / `ImportFile*` / `ImportRow*` 类名与 `import_batches` 表名，不随模块名泛化而重命名。

## 统一响应

- `ApiResponse<T>` 放 `common/api`，不放 `util`。
- 所有 `/api` 接口统一返回 `ApiResponse<T>`，HTTP 状态码保留表示成功/失败类别。
- 失败统一用 `ApiCode` 枚举业务码，不设默认 400 兜底。
- 工厂方法：成功用 `success(...)`，只有提示文案用 `successMessage(...)`，失败用 `fail(...)`；不再使用 `ok`/`message`。

## 事务注解约定

- 写事务统一 `@Transactional(rollbackFor = Exception.class)`：显式声明回滚范围，防止事务方法日后引入受检异常时按缺省规则（只回滚非受检异常）静默提交。
- 只读事务用 `@Transactional(readOnly = true)`；任何用法都不允许出现无属性的裸 `@Transactional`，也不允许带其他属性却缺 `rollbackFor`/`readOnly`（单行声明）。
- Checkstyle 规则（`server/config/checkstyle/checkstyle.xml`，id=BareTransactional）同时拦截裸注解与属性不合规写法；`server/config/checkstyle/suppressions.xml` 无文件级豁免。
- 事务边界在 Service：Dao（`dao/jpa`、`dao/mybatis`）与 LLM 组件（`modules/practice/llm`）不声明 `@Transactional`，由调用方 Service 显式开启事务；`TransactionalAnnotationConventionTest` 守住该约束。
- 事务内受检异常的零持久化行为由集成测试锁定。

## 技术版本

| 项 | 版本 |
|---|---|
| Java | 25 |
| Spring Boot | 4.1.2 |
| MySQL | 8 |
| Redis | 限流计数（L2 业务缓存未接入） |
| 学员端 | React 19 + TypeScript + Vite + Tailwind CSS 4 |
| 管理端 | React 19 + Vite 8 + TypeScript + Ant Design 6 + UnoCSS（Skyroc Admin 精简模板） |

Java 25 用法：

- `record` 用于 DTO、`@ConfigurationProperties`、值对象，不用于 JPA 实体。
- 传输对象按去向分包子包：**对客户端的响应/视图**（`*Response`/`*View`/`*Page` 及响应负载如 token 记录）放模块 `vo`（或 `service/vo`）子包；**请求/命令/跨模块内部传输**（`*Request`/`*Command`/`*Patch` 及内部载体）放 `dto`（或 `service/dto`）。跨模块只传 `vo`/`dto`，不传实体。
- `sealed` 用于封闭判定集，如 `Correct / NeedsWork / Skipped`。
- 虚拟线程由 `spring.threads.virtual.enabled` 控制，不单独写 `VirtualThreadConfig`；当前默认关闭，只有在目标环境重跑并发压测通过后才可开启。

## 前端

### 学员端 `web/`

| 项 | 值 |
|---|---|
| 目录 | `web/` |
| 包名 | `@yilian/web` |
| 可见性 | `"private": true` |
| 构建 | Vite + React + TypeScript + Tailwind CSS 4 |

```
web/src/
├─ App.tsx / main.tsx
├─ router/                # TanStack Router 路由表、登录态探针与 401 处理
├─ layouts/               # AppShell（顶栏、页脚、命令面板、离线/更新提示）
├─ features/
│  ├─ auth/               # 登录/注册页、游客记录迁入、TOTP、会话清理
│  ├─ placement/          # 三题定级页
│  ├─ practice/           # 练习页、判分纯函数、离线队列、草稿、答疑面板、选题清单
│  ├─ review/             # 复习队列、7 日到期日历、降载与顺延
│  ├─ stats/              # 统计页
│  ├─ today/              # 今日启动台
│  ├─ settings/           # 设置页、TOTP 卡片、删号弹窗、快捷键
│  └─ uploads/            # 题库/题目查询的公共 API 与 Zod schema
├─ components/            # 公共反馈组件与 ui 基础件
├─ hooks/                 # 在线状态、键盘避让、快捷键
├─ lib/
│  ├─ api.ts              # 请求分发：mock / 游客本地引擎 / 真实后端（LOCAL_ROUTE_GROUPS）
│  ├─ api/                # 公共请求辅助
│  ├─ local-engine/       # 本地练习引擎（判分、排程、统计、IndexedDB 存储）
│  ├─ schemas/            # 公共 Zod 契约
│  ├─ query.ts / pwa.ts / mock-flag.ts / api-error.ts
├─ mocks/                 # 演示数据层（VITE_USE_MOCK 控制）
├─ store/                 # Zustand 会话与设置状态
├─ utils/                 # 格式化、日期、样式工具
└─ test/                  # 测试基础设施与结构守卫
```

- 路由：`/` 与 `/today`（今日）、`/practice`、`/review`、`/stats`、`/settings`、`/placement`、`/login`、`/register`；旧 `/admin` 路由已删除，学员端只面向学员。
- 数据源：登录用户请求真实后端；游客由本地引擎应答（`lib/api.ts` 按登录态分流）；`VITE_USE_MOCK=true` 时走演示数据层。
- 状态：TanStack Query 管理服务端/本地数据缓存，Zustand 只放会话与设置等轻状态。
- 无独立 UI 依赖库目录：`components/ui/` 维护最小基础件；样式 token 放 Tailwind `@theme`（「稿纸与朱笔」）。
- PWA：`public/manifest.webmanifest` + 手写 `public/sw.js`（只缓存 `/assets/` 构建产物，不缓存导航与 `/api`，更新需用户确认）。

### 管理端 `admin/`

独立应用 `admin/`（包名 `@yilian/admin`，`private`），使用 Skyroc Admin 精简模板作为 UI / 工程骨架；不 import `web/src` 业务代码。认证与接口契约沿用后端现有实现（见 `docs/API.md` 与 `admin/README.md`）。

```
admin/src/
├─ framework/             # Skyroc 运行时（MIT 第三方代码，含 LICENSE；不随业务重构）
├─ features/
│  ├─ auth/               # 内存 token、CSRF、refresh 续签、登录面板
│  ├─ admin-shared/       # ReasonDialog、PageError、格式化/标签/时间范围工具
│  ├─ overview/ users/ banks/ sentences/ appeals/ models/ generation/ errors/ ops/ audit-logs/
│  ├─ antd/ router/ menus/ effects/
├─ pages/                 # 文件路由：(auth)/login、(admin)/<10 页>、(errors)
├─ service/
│  ├─ api-error.ts / http.ts / request.ts / adapter.ts / queryClient.ts
│  └─ api/                # 按域维护 Zod schema 与请求函数（auth/common/users/banks/sentences/appeals/llm/uploads/errors/ops/overview）
├─ locales/ plugins/ styles/ test/ types/ utils/
└─ theme.ts               # Skyroc 官方默认主题的生产覆盖项
```

- 路由（TanStack Router 文件路由，静态菜单按路由元数据生成）：`/login`、`/login-out`、`/overview`（默认首页）、`/users`、`/banks`、`/sentences`、`/appeals`、`/models`、`/generation`、`/errors`、`/ops`、`/audit-logs`、`/403`、`/404`、`/500`。
- 认证分层：`service/http.ts` 直连认证端点（验证码、登录、TOTP、刷新、登出），`service/request/index.ts` 处理业务请求的错误信封、40100 自动 refresh 重试与 CSRF 失败重试一次；access token 只存模块内存，页面刷新经 HttpOnly refresh Cookie 恢复会话。
- API 分层：`service/api/<domain>/{urls,schema,api}.ts` 维护 Zod 契约与请求函数，字段以 `docs/API.md` 为唯一事实源，不从 `web/src` 引用任何代码或类型。
- 权限：路由守卫只做未登录跳转与管理员界面分流；`/api/admin/**` 的 `ROLE_ADMIN` 仍由服务端强制；不沿用模板的 mock 登录、localStorage token 或前端权限菜单。
- 开发与预览：`vite.config.ts` 通过同源 `/api` 与 `/actuator` 代理转发到 `http://localhost:8080`，开发端口 `127.0.0.1:9527`；`.env` 固定 `VITE_ROUTE_HOME=/overview`。

## 命名规则

- Java 包名全小写，不用下划线、连字符、大写。
- Maven `artifactId` 用连字符。
- npm 包名小写，优先 scoped。
- 不写 `...yilian.server`，`server` 重复且无信息量。
- 目录用 `web`、`admin`，不用错拼或同义目录名。
- Docker 标签若使用，用 commit sha，不用 `latest` 部署。

## 域名

`yilian.com`、`yilian.dev`、`yilian.app`、`getyilian.com` 均已注册，暂不购买。

需要上线时优先：

- `yilian.study`、`yilian.tools` 等后缀；
- 已有域名下开子域：`yilian.<你的域名>`。

不为域名更换产品名。

## 备选名

| 名称 | 结论 | 原因 |
|---|---|---|
| **译练 / yilian** | 采用 | 语义透明、方向无关、两字好记 |
| `sentencelab` | 备选 | 无冲突，记忆度一般 |
| `recast` | 否决 | npm 同名库周下载量极高，搜索被压 |
| `transdrill` | 否决 | 域名已被注册，且与牙科器械同名 |
| `zh2en` | 否决 | 语言方向写死，无法扩展 |

商标建议核查第 9 / 41 / 42 类。
