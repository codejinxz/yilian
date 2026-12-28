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
| 前端包名 | `@yilian/web`（private） |
| 仓库 | `github.com/codejinxz/yilian` |
| Docker 镜像 | `ghcr.io/codejinxz/yilian-server:<sha>` |

groupId 走 GitHub 验证路径，不需要自购域名；以后发布到 Maven Central 时按 GitHub 流程验证 `io.github.codejinxz` 即可。

## 仓库

单 monorepo，不拆双仓库：

```
yilian/
├─ AGENTS.md
├─ README.md
├─ docs/
├─ prototype/
├─ server/            # yilian-server
└─ web/               # @yilian/web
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

## 包结构

按功能分包，单模块；业务模块统一收在 `modules/` 下，实体放在各自模块内，根级不设 `entity`。

```
io.github.codejinxz.yilian
├─ YilianApplication            # 启动类；根包下只有这一个类
├─ common/                      # 横切基础设施，不参与跨模块规则
│  ├─ api/                      # ApiResponse、ApiCode、PageResponse、全局异常
│  ├─ config/                   # 缓存、MyBatis、时间、OpenAPI 等通用配置
│  ├─ idempotency/              # @Idempotent + 唯一键幂等
│  ├─ logging/                  # 结构化日志、@OperationLog 切面、error_log 记录与脱敏、分区维护
│  ├─ ratelimit/                # @RateLimit + Redis 滑动窗口
│  ├─ security/                 # 过滤器、JWT、密文、CSRF、会话安全
│  ├─ session/                  # refresh 会话守卫
│  ├─ storage/                  # ObjectStorage 与 LOCAL/云 OSS SPI
│  └─ util/                     # 纯函数工具：字符串、时间、ID、密码、用户名、Web
└─ modules/                     # 业务模块；新增业务域一律加在这里，不回到根级
   ├─ admin/                    # 管理端：用户、审计与异常日志、总览、邀请码、生成导入、运维
   │  ├─ controller
   │  ├─ dao                    # Dao 接口；dao/mybatis 为查询适配器与行对象，dao/jdbc 为 JDBC 适配器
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
   │  ├─ llm                    # 供应商客户端、注册表、成本计算与预算护栏
   │  ├─ optimizer              # FSRS 参数优化
   │  ├─ scheduler              # FSRS 排程参数
   │  └─ service                # 接口；service/impl 实现，service/dto、service/vo
   ├─ system/                   # 用户与系统基础设施：账号、设置、邀请码、bootstrap 管理员
   │  ├─ bootstrap              # bootstrap 管理员启动钩子
   │  ├─ dao                    # Dao 接口；dao/jpa 为 JpaRepository 与 Jpa*Dao 适配器
   │  ├─ entity
   │  ├─ job                    # 账号匿名化等定时任务
   │  └─ service                # 接口；service/impl 实现，service/dto 跨模块传输，service/vo 响应
   └─ upload/                   # 通用上传/导入：文件上传、断点续跑、批次状态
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

- `common` 只放跨模块基础设施，业务逻辑回各自模块；`common` **不强制** `service`/`service.impl` 双层，避免为无替换价值的实现制造 `Impl` 样板。
- 业务模块一律位于 `io.github.codejinxz.yilian.modules.<域>`；根包下除启动类外不直接放类。该约束由 `LayeringArchTest` 的结构规则守住，新增业务包回到根级会测试失败。
- 模块内分层固定 `controller` → `service`（接口） → `service.impl`（`*Impl`） → `dao`；启动钩子放 `bootstrap`，模块异常放 `exception`，DAO 适配器放 `dao/jpa`、`dao/mybatis`。
- Controller 不得直接调用 Dao/Repository；跨模块只调 `service` 接口，传递 DTO。
- `common` 组件只有在类数 >10 且跨 ≥4 种角色时才拆 `annotation`/`aspect`/`filter` 子包；`logging` 已达到该阈值，但本轮不做纯搬迁，后续新增注解/过滤器时优先拆分。
- 新增业务域模块必须先更新本文件与 AGENTS，不得以“临时目录”绕过评审。
- `upload` 是通用上传/导入基础设施；具体导入业务仍保留 `ImportBatch*` / `ImportFile*` / `ImportRow*` 类名与 `import_batch` 表名，不随模块名泛化而重命名。
## 统一响应

- `ApiResponse<T>` 放 `common/api`，不放 `util`。
- 所有 `/api` 接口统一返回 `ApiResponse<T>`，HTTP 状态码保留表示成功/失败类别。
- 失败统一用 `ApiCode` 枚举业务码，不设默认 400 兜底。
- 工厂方法：成功用 `success(...)`，只有提示文案用 `successMessage(...)`，失败用 `fail(...)`；不再使用 `ok`/`message`。

## 事务注解约定

- 写事务统一 `@Transactional(rollbackFor = Exception.class)`：显式声明回滚范围，防止事务方法日后引入受检异常时按缺省规则（只回滚非受检异常）静默提交。
- 只读事务用 `@Transactional(readOnly = true)`；任何用法都不允许出现无属性的裸 `@Transactional` 行。
- 新增裸注解由 Checkstyle 规则（`server/config/checkstyle/checkstyle.xml`，id=BareTransactional）拦截；存量代码经 `server/config/checkstyle/suppressions.xml` 文件级豁免渐进替换，替换完成后逐条删除对应豁免行。
- 受检异常回滚行为由集成测试锁定：事务内抛 `IOException` 断言零持久化；对照组（带属性但缺 rollbackFor）确认缺省规则会持久化，作为约定必要性的反例样本。

## 技术版本

| 项 | 版本 |
|---|---|
| Java | 25 |
| Spring Boot | 4.1.2 |
| MySQL | 8 |
| 前端 | React 19 + TypeScript + Vite |

Java 25 用法：

- `record` 用于 DTO、`@ConfigurationProperties`、值对象，不用于 JPA 实体。
- 传输对象按去向分包子包：**对客户端的响应/视图**（`*Response`/`*View`/`*Page` 及响应负载如 token 记录）放模块 `vo`（或 `service/vo`）子包；**请求/命令/跨模块内部传输**（`*Request`/`*Command`/`*Patch` 及内部载体）放 `dto`（或 `service/dto`）。跨模块只传 `vo`/`dto`，不传实体。
- `sealed` 用于封闭判定集，如 `Correct / NeedsWork / Skipped`。
- 虚拟线程由 `spring.threads.virtual.enabled` 控制，不单独写 `VirtualThreadConfig`；当前默认关闭，只有在目标环境重跑并发压测通过后才可开启。

## 前端

| 项 | 值 |
|---|---|
| 目录 | `web/` |
| 包名 | `@yilian/web` |
| 可见性 | `"private": true` |
| 构建 | Vite + React + TypeScript |

**管理端**：独立应用 `admin/`（包名 `@yilian/admin`，`private`），使用 Skyroc Admin 精简模板作为 UI / 工程骨架；不 import `web/src`，认证与接口契约沿用后端现有实现（见 `admin/README.md`）。

## 命名规则

- Java 包名全小写，不用下划线、连字符、大写。
- Maven `artifactId` 用连字符。
- npm 包名小写，优先 scoped。
- 不写 `...yilian.server`，`server` 重复且无信息量。
- 目录用 `web`，不用 `fronted` 或 `frontend`。
- Docker 标签用 commit sha，不用 `latest` 部署。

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
