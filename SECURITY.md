# 安全策略

## 密钥与凭据红线

- 密钥只进环境变量或 secret；不进 git、不进日志、不进数据库明文。prod 不读取 `.env`。
- 本机开发凭据只放在 `server/config/application-local.yml`（已被 `.gitignore` 忽略），仓库仅提交 `.example` 模板；模板中的占位口令必须替换为本机值，禁止复用到共享或生产环境。
- prod 缺失数据库凭据、`YILIAN_JWT_SECRET`、bootstrap 管理员密码或仍使用默认值时启动直接失败；密码至少 12 字符且拒绝常见弱口令。
- LLM Provider API 密钥与管理端加密存储的凭据使用 AES-256-GCM，主密钥只来自环境变量 `YILIAN_SECRET_MASTER_KEY`（prod 缺失或仍为占位值时启动失败）；密文不回显、不进日志，管理端只显示尾号或是否已配置。
- TOTP 密钥与恢复码仅以加密/哈希形式落库；明文密钥、恢复码只在启用流程的响应中出现一次。登录密码使用 BCrypt 存储。
- 认证失败、业务异常、越权与 CSRF 失败等已知结果不写异常表；未知异常写入 `error_log`，不得写入密码、token、完整译文或题目原文。

## 当前安全机制

- **双 token 会话**：access token 为 10–15 分钟 JWT，只存前端内存并通过 `Authorization: Bearer` 发送，不使用黑名单；refresh token 为不透明值，存 Spring Session JDBC，Cookie 为 `HttpOnly + Secure + SameSite=Strict + Path=/api/auth`。刷新时轮换 session id；登出、改密、账号停用/删除与管理员重置凭据会吊销该用户全部 refresh 会话。
- **CSRF 与验证码**：非 GET 请求需带 `X-XSRF-TOKEN`（来自 `XSRF-TOKEN` Cookie 或 `/api/auth/csrf`），失败返回 `40301`；登录与注册支持图形验证码，默认开启。
- **两步验证（TOTP）**：所有登录用户可启用，使用 8 位动态码与一次性恢复码；密码正确但已启用 TOTP 时登录返回 `40305` 挑战，再完成第二步。管理员 2FA 是公网部署硬前置，且须限制管理入口来源（具体方式按 `AGENTS.md` §3.7 待产品确认）。
- **权限在服务端**：`/api/admin/**` 强制要求 `ROLE_ADMIN`，未认证返回 HTTP 401、无权限返回 HTTP 403（统一 `ApiResponse` 信封）；前端隐藏与菜单分流不算权限。
- **管理端独立认证**：独立应用 `admin/` 使用真实登录接口（验证码、TOTP 第二步、refresh Cookie 静默续签、CSRF），access token 只存内存；不写死凭据、不关闭验证码或两步验证、不提供 mock 登录开关。
- **审计与隐私**：写接口通过 `@OperationLog` 记录操作者、客户端 IP、结果与耗时，动态原因与对象由业务显式提供；管理员查看作答原文必须选择原因并写入审计，不提供批量导出；用户数据导出仅限本人或管理员单用户导出。
- **限流与幂等**：登录、注册、答疑、复核、改密、2FA、删号等敏感操作有限流（超限返回 `42900` 并带 `Retry-After`，Redis 不可用时按既有降级策略放行）；作答提交以 `attemptId` 与数据库唯一约束保证幂等。
- **账号生命周期**：用户与内容删除一律软删；账号自助删除后进入 30 天冷静期，到期由定时任务匿名化身份字段，学习记录 append-only 保留；系统保护最后一个管理员，禁止停用/删除/降级。
- **日志与异常**：仅 prod 输出结构化 JSON 日志，包含 `traceId`、脱敏 `userId`、`clientIp`、`module`、`action`、`durationMs` 等字段；local 为人类可读格式；`error_log` 按月分区并定时维护。
- **响应与错误**：统一 `ApiResponse` 信封与业务码，未知异常返回通用文案，不把堆栈返回客户端；安全响应头（CSP、HSTS 等）由后端统一设置。

更细的红线与策略参数见 [AGENTS.md](AGENTS.md) §3.7 与 [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)。

## 报告漏洞

请不要以公开 issue 报告未披露的漏洞。通过 GitHub 私信联系 [codejinxz](https://github.com/codejinxz)，
或在仓库内以 `security:` 前缀的受限 issue 说明影响面。收到后 72 小时内响应。
