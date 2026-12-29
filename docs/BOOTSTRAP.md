# 本机启动与验证（BOOTSTRAP）

本文件说明如何在一台新机器上跑通译练三端：后端 `server/`、学员端 `web/`、独立管理端 `admin/`。当前能力与接口契约见 `docs/PRD.md` 与 `docs/API.md`。

## 1. 前置工具

| 工具 | 版本 / 说明 |
|---|---|
| JDK | 25（`server/pom.xml` 固定 `java.version=25`；`java -version` 与 `JAVA_HOME` 需指向 25） |
| Maven | 使用仓库自带 `server/mvnw.cmd`（Maven Wrapper），无需全局安装 |
| Node.js | 24（管理端要求 ≥ 22.12） |
| pnpm | 12（通过 Corepack 调用；`web/package.json` 与 `admin/package.json` 均固定 `pnpm@12.15.0`） |
| MySQL | 8（本机服务，开发库 `yilian`、测试库 `yilian_test`） |
| Redis | 本机服务，用于限流计数；未启动时限流 fail-open、不阻塞主链路 |
| 浏览器 | 支持 Cookie / ES2022 / IndexedDB |

```powershell
java -version
node -v
corepack enable pnpm
pnpm -v
```

## 2. 首次启动

### 2.1 本地配置

本机已安装 MySQL 和 Redis 时直接使用本机服务，不需要 `.env`，也不需要 Docker。仓库不提供 docker-compose 文件。

后端本地值统一放在 `server/config/application-local.yml`。该文件含本机明文凭据，已被 `.gitignore` 忽略，且**不在 classpath 中，不会打进 jar**；仓库只提交占位模板 `server/config/application-local.yml.example`。新机器首次启动时先复制模板：

```powershell
Copy-Item server/config/application-local.yml.example server/config/application-local.yml
```

至少把复制后的 `application-local.yml` 中 `spring.datasource.password` 改成本机 MySQL 的真实密码。模板中的占位值：

- MySQL：`localhost:3306`，开发库 `yilian`，账号 `root` / `change-me-local-db-password`（必须改成真实密码后才能启动）
- Redis：`localhost:6379`，无密码
- JWT：`local-dev-only` 前缀的开发示例密钥，只能用于 `local`，不能复用到其他环境
- bootstrap 管理员：`admin` / `change-me-now`（仅本机）
- 加密主密钥：`local` 可用文档化开发值（`YILIAN_SECRET_MASTER_KEY` 未设置时回落到内置 dev 默认值），仅用于本机加密 provider 密钥与 TOTP 密钥；`prod` 必须显式设置至少 32 字节的随机 `YILIAN_SECRET_MASTER_KEY`

不要提交修改后的 `application-local.yml`，也不要把它复制到共享环境。部署到 `prod` 时必须通过环境变量 / secret 提供数据库凭据、至少 32 字节的随机 `YILIAN_JWT_SECRET`（access token TTL 10–15 分钟）、`YILIAN_SECRET_MASTER_KEY` 与 bootstrap 管理员密码；`prod` 不读取 `.env`。

### 2.2 确认 MySQL 与 Redis

```powershell
Get-Service MySQL80, Redis
```

两个服务应为 `Running`。可用下面的只读命令确认账号和库：

```powershell
mysql --host=127.0.0.1 --port=3306 --user=root -p -e "SHOW DATABASES LIKE 'yilian'; SELECT 1;"
```

`yilian` 库不存在时先创建（只建库，不建业务表；Flyway 负责建表）：

```sql
CREATE DATABASE IF NOT EXISTS yilian
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
```

Redis 无密码时用 `redis-cli -h 127.0.0.1 -p 6379 PING` 验证应返回 `PONG`。

### 2.3 启动后端

```powershell
cd server
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local" "-Dspring-boot.run.arguments=--spring.config.additional-location=optional:file:./config/"
```

必须显式指定 profile，并通过 `additional-location` 加载 `server/config/application-local.yml`。项目不提供默认 profile：不设 profile 时 JWT secret、数据库凭据等关键配置为空，应用会直接启动失败，避免生产漏配置时回退到 local。

首次启动会：

1. Flyway 顺序执行 `db/migration/` 下的迁移（当前 V1–V17，覆盖基线、异常日志、限流与幂等、账号与审计、导入批次、内容、练习与复习、索引与外键调整、Prompt/密钥/TOTP/成本列/匿名化列）；
2. Hibernate 以 `ddl-auto=validate` 校验表结构；
3. 创建 bootstrap 管理员（`local` 默认 `admin` / `change-me-now`，初始 `passwordChanged=false`，首次登录需先改密）；
4. 在 8080 端口提供服务；`local` 控制台为人类可读日志，`prod` 才启用 logstash JSON 结构化日志；springdoc/swagger 仅在 `local` 且未同时激活 `prod` 时开放。

### 2.4 认证模型

- access token：JWT，15 分钟，只保存在前端内存，请求头 `Authorization: Bearer <token>`，不使用黑名单。
- refresh token：不透明值，Spring Session JDBC 保存；Cookie 名默认 `YILIAN_REFRESH`，`HttpOnly + SameSite=Strict + Path=/api/auth`，30 天有效；`prod` 强制 `Secure`，`local` 为 HTTP 明文调试关闭 `Secure`。
- 刷新：`POST /api/auth/refresh` 使用 refresh Cookie 换新 access token 并轮换 session id；旧 Cookie 立即失效。
- 吊销：登出、改密、管理员重置密码、停用/软删账号、管理员重置/关闭两步验证都会吊销该用户全部 refresh 会话；旧 access token 最多再存活 15 分钟。
- 首次登录强制改密：access token 中 `pwdChanged=false` 时，除 `/api/auth/me`、`/api/auth/password`、`/api/auth/logout`、`/api/auth/csrf` 外的 `/api/**` 返回 `40303`。
- 图形验证码：登录、注册默认要求（`yilian.security.captcha.enabled=true`）；`GET /api/auth/captcha-image` 下发挑战，5 分钟内一次性有效。本机可通过配置或启动参数关闭。
- 两步验证：TOTP（RFC 6238，8 位、30 秒步长）；密码正确且已启用 2FA 时登录返回 `40305` 与 5 分钟有效的 `challengeToken`，再调用 `POST /api/auth/login/totp` 输入动态码或一次性恢复码完成登录。
- CSRF：登录、刷新、登出以及所有非 GET 请求都要回填 `X-XSRF-TOKEN`；`XSRF-TOKEN` 为可读 Cookie（`Path=/`、`SameSite=Strict`、prod `Secure`）；失败返回 `40301`。
- 操作日志：写接口标注 `@OperationLog(module, action)` 后由 AOP 输出操作摘要并写入 `admin_audit_log`；动态对象与原因由 `OperationLogContext` 提供；读接口不标。
- 异常日志：只有未知异常写入 `error_log`（月分区，默认保留 30 天）；密码错误、参数校验、404/405/415、越权/CSRF 不写。
- 统一响应：所有 `/api` 接口返回 `ApiResponse<T>` 信封（`code=0` 表示成功，HTTP 状态码保留成功/失败类别）；失败同样返回信封。

### 2.5 启动学员端

另开一个终端：

```powershell
cd web
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

打开 <http://localhost:5173>。Vite 把 `/api`、`/actuator` 代理到 `http://localhost:8080`。若 5173 被系统保留端口段占用（报 `EACCES`），可用 `corepack pnpm dev --port 5273` 换端口。

- 演示模式：`$env:VITE_USE_MOCK="true"; corepack pnpm dev` 启用学员端前端 mock 演示层，不依赖后端；管理功能不在学员端提供。
- 游客模式：不登录可直接定级与练习；练习、复习、统计数据由本机引擎存于 IndexedDB，服务端零写请求。
- 登录态：练习、复习、统计请求走服务端；当前页断网可作答并进入本地离线队列，恢复网络自动补交。
- 生产构建的 Service Worker 仅在 `vite build` 后生效，dev 不注册；新版本必须由用户确认刷新后生效。
- 本地样式为 Tailwind CSS 4（`@tailwindcss/vite`），UI 基础件在 `web/src/components/ui/`。
- pnpm 12 默认拦截依赖构建脚本，`web/pnpm-workspace.yaml` 显式允许 `esbuild`；`admin/pnpm-workspace.yaml` 允许其所需构建脚本，否则 `pnpm install` 会以 `ERR_PNPM_IGNORED_BUILDS` 结束。

### 2.6 启动管理端

管理端是独立应用 `admin/`，独立依赖与构建，不 import `web/src`。

```powershell
cd admin
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

打开 <http://127.0.0.1:9527>。开发服务器把同源 `/api` 与 `/actuator` 原样转发到 `http://localhost:8080`（生产态同样使用同源 `/api` 反向代理），保证 refresh Cookie 的 `Path=/api/auth` 路径匹配。

- 登录：图形验证码 + 密码；已开启 TOTP 的账号进入第二步验证码或恢复码。
- 默认首页 `/overview`；10 个管理页面为 `/overview`、`/users`、`/banks`、`/sentences`、`/appeals`、`/models`、`/generation`、`/errors`、`/ops`、`/audit-logs`。
- 旧 `web/` 的 `/admin` 路由与旧管理端实现已删除；管理功能只在 `admin/` 提供。
- 管理端不沿用模板的 mock 登录、localStorage 持久化 token 或前端权限菜单；菜单按静态路由元数据生成，角色权限仍由服务端 `/api/admin/**` 强制。

## 3. 默认管理员与改密 / 重置 SOP

- `local`：默认用户名 `admin`，密码 `change-me-now`；既有本地库继续使用时，实际口令以 `server/config/application-local.yml` 为准。
- `prod`：必须提供 `YILIAN_BOOTSTRAP_ADMIN_USERNAME` 与 `YILIAN_BOOTSTRAP_ADMIN_PASSWORD`；密码至少 12 字符、不能等于用户名、不能是 `change-me-now` 或常见弱口令、UTF-8 ≤ 72 字节，否则**启动直接失败**。同时必须提供 `YILIAN_JWT_SECRET`（至少 32 字节随机值，TTL 10–15 分钟）与 `YILIAN_SECRET_MASTER_KEY`。
- 密码以 BCrypt（strength 10）写入 `users.password_hash`，不写 yml、SQL、日志，也不进入 git。
- bootstrap 管理员由启动钩子幂等维护：不存在则创建；被停用则重新启用；被降级则提升为 `ADMIN`；健康管理员不被覆盖。

首次改密（bootstrap 管理员初始 `passwordChanged=false`，改密前业务接口返回 `40303`）：

```powershell
# 登录后拿到 accessToken，再调用 PUT /api/auth/password（需 CSRF 头）
# 请求体：{"currentPassword":"change-me-now","newPassword":"<至少 8 位的非弱口令>"}
# 改密会吊销该用户全部 refresh 会话，需要用新密码重新登录
```

当前学员端与管理端均未提供独立的改密页面，首次改密可用第 4 节 curl 流程完成。

忘记密码 / 重置（一次性恢复开关）：

```powershell
# 1. 修改 server/config/application-local.yml（prod 用环境变量）中的 bootstrap 密码
# 2. 临时把 reset-password-on-startup 设为 true（prod：YILIAN_BOOTSTRAP_ADMIN_RESET_PASSWORD=true）
# 3. 重启后端一次，确认新密码可登录
# 4. 把 reset-password-on-startup 改回 false，再重启
```

- 重置会更新密码哈希、解锁账号并吊销该管理员已有的 refresh 会话；旧 access token 最多再存活 15 分钟；日志只记录「已重置/已吊销」，不记录密码。
- 一次性开关带「已应用」标记文件（默认 `./data/bootstrap-admin-reset.marker`，存配置口令的 BCrypt 哈希）：相同配置值重复启动不会再次重置，也不会反复吊销会话；需要再次重置时换一个新的配置密码值。
- 管理员在管理端 `/users` 可重置其他用户的密码（生成一次性临时口令，置 `password_changed=false` 强制改密并吊销会话）和两步验证（必填原因并审计）；允许对自己重置 2FA 作为丢失验证器时的解救通道；不能通过管理接口重置自己的密码，自助改密走 `PUT /api/auth/password`。

## 4. 健康检查与登录链路（curl）

以下命令在仓库根目录执行。默认配置开启图形验证码；为便于脚本演示，下面的登录示例假设本机后端以关闭验证码的方式启动（在 2.3 的启动参数末尾追加 `--yilian.security.captcha.enabled=false`，或临时在 `application-local.yml` 设 `yilian.security.captcha.enabled: false`）。验证码开启时，登录请求体还需带 `captchaId` 与 `captchaCode`（从 `GET /api/auth/captcha-image` 取图识读）。

```powershell
# 1) 公开健康检查（actuator 不属于 /api，不套 ApiResponse）
curl.exe -s http://localhost:8080/actuator/health
# => {"groups":["liveness","readiness"],"status":"UP"}

# 2) 取 CSRF 令牌，同时写入 cookies.txt（令牌在响应的 data.token 中）
$csrf = (curl.exe -s -c cookies.txt http://localhost:8080/api/auth/csrf | ConvertFrom-Json).data.token

# 3) 登录（把 JSON 写入临时文件，避免 PowerShell 吞掉引号）
$loginFile = Join-Path $env:TEMP 'yilian-login.json'
Set-Content -Path $loginFile -Value '{"username":"admin","password":"change-me-now"}' -Encoding ascii
$login = curl.exe -s -b cookies.txt -c cookies.txt -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $csrf" --data-binary "@$loginFile" http://localhost:8080/api/auth/login
$login
# => {"code":0,"data":{"accessToken":"eyJ...","tokenType":"Bearer","expiresIn":900,"user":{...}},"message":"success"}
$token = ($login | ConvertFrom-Json).data.accessToken

# 4) 当前用户：必须带 Bearer access token（新库 bootstrap 管理员 passwordChanged=false）
curl.exe -s -H "Authorization: Bearer $token" http://localhost:8080/api/auth/me
# => {"code":0,"data":{"id":"1","username":"admin","role":"ADMIN","passwordChanged":false},"message":"success"}

# 5) 改初始密码（新库 bootstrap 管理员或管理员重置过密码的账号）：
#    先取一次 CSRF，再带 Bearer 调用 PUT /api/auth/password
$csrf2 = (curl.exe -s -b cookies.txt -c cookies.txt http://localhost:8080/api/auth/csrf | ConvertFrom-Json).data.token
$pwdFile = Join-Path $env:TEMP 'yilian-password.json'
Set-Content -Path $pwdFile -Value '{"currentPassword":"change-me-now","newPassword":"change-me-now-2026"}' -Encoding ascii
curl.exe -s -b cookies.txt -c cookies.txt -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $csrf2" -H "Authorization: Bearer $token" -X PUT --data-binary "@$pwdFile" http://localhost:8080/api/auth/password
# => {"code":0,"data":null,"message":"密码已更新"}
# 改密会吊销该用户全部 refresh 会话，需要用新密码重新登录后再继续后续步骤

# 6) 用新密码重新登录（清空旧 cookies.txt；演示假设验证码关闭）
Set-Content -Path $loginFile -Value '{"username":"admin","password":"change-me-now-2026"}' -Encoding ascii
$csrf3 = (curl.exe -s -c cookies.txt http://localhost:8080/api/auth/csrf | ConvertFrom-Json).data.token
$login2 = curl.exe -s -b cookies.txt -c cookies.txt -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $csrf3" --data-binary "@$loginFile" http://localhost:8080/api/auth/login
$token2 = ($login2 | ConvertFrom-Json).data.accessToken

# 7) 刷新 access token（会轮换 refresh cookie；需当前 CSRF；此时 passwordChanged=true）
$csrf4 = (curl.exe -s -b cookies.txt -c cookies.txt http://localhost:8080/api/auth/csrf | ConvertFrom-Json).data.token
$refresh = curl.exe -s -b cookies.txt -c cookies.txt -H "X-XSRF-TOKEN: $csrf4" -X POST http://localhost:8080/api/auth/refresh
$refresh
# => {"code":0,"data":{"accessToken":"eyJ...","tokenType":"Bearer","expiresIn":900,"user":{...}},"message":"success"}
$newToken = ($refresh | ConvertFrom-Json).data.accessToken

# 8) 登出（HTTP 200 + ApiResponse；access token 是否过期都能调用）
curl.exe -s -i -b cookies.txt -c cookies.txt -H "X-XSRF-TOKEN: $csrf4" -H "Authorization: Bearer $newToken" -X POST http://localhost:8080/api/auth/logout
# => HTTP/1.1 200
# => {"code":0,"data":null,"message":"已退出登录"}

# 9) 登出后 refresh 必须 401；登出已吊销该用户全部 refresh 会话。
$csrf5 = (curl.exe -s -b cookies.txt -c cookies.txt http://localhost:8080/api/auth/csrf | ConvertFrom-Json).data.token
curl.exe -s -i -b cookies.txt -H "X-XSRF-TOKEN: $csrf5" -X POST http://localhost:8080/api/auth/refresh
# => HTTP/1.1 401
# => {"code":40100,"data":null,"message":"请先登录"}
```

所有 `/api` 接口统一返回 `ApiResponse<T>` 信封：`code` 是业务码（`0` 表示成功），`message` 是提示文案，`data` 是业务数据；HTTP 状态码仍然保留，只表示成功/失败类别（2xx 成功、4xx 客户端错误、5xx 服务端异常），具体原因看 `code`。错误同样返回 `ApiResponse`，不使用 `ProblemDetail`。

CSRF 规则：`XSRF-TOKEN` 是 HttpOnly=false 的 Cookie，`SameSite=Strict`，`Path=/`，`prod` 下 `Secure`；前端读取后回填 `X-XSRF-TOKEN` 请求头。登录、刷新、登出等非 GET 请求都必须带这个头；服务端用 `40301` 表示 CSRF 失效，前端会重新获取一次 token 后重试。

## 5. 验证命令

```powershell
# 后端（在仓库根执行）
.\server\mvnw.cmd test
.\server\mvnw.cmd fmt:check
.\server\mvnw.cmd -DskipTests package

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

# 仓库检查
git diff --check
git status --short
```

说明：

- `mvnw.cmd test` 会真实运行本机 MySQL 集成测试，不依赖 Docker / Testcontainers，也不 skip；Checkstyle 在 validate 阶段执行。测试使用独立库 `yilian_test`，不会读写开发库 `yilian`；数据源与 bootstrap/JWT/主密钥值统一由随代码入库的 `server/src/test/resources/application-test.yml` 提供，并按 `YILIAN_TEST_DB_HOST`、`YILIAN_TEST_DB_PORT`、`YILIAN_TEST_DB_USERNAME`、`YILIAN_TEST_DB_PASSWORD`、`YILIAN_TEST_DB_NAME` 环境变量覆盖。
- 测试库口令分三层：**本机**缺省回落到文档化的本机 dev 默认值 `root / 123456`（仅限本机开发，不是机密，禁止复用到共享/生产环境）；**开发者**可用上述环境变量覆盖（PowerShell：`$env:YILIAN_TEST_DB_PASSWORD = '<本机 MySQL root 口令>'`）；**CI** 必须用 `YILIAN_TEST_DB_PASSWORD` 注入每次运行的随机口令。
- 前置条件：可用的 MySQL 测试实例；不可达时集成测试会在建库阶段**显式失败并给出修复指引**（不是 skip）。集成测试关闭了 Redis 健康指示器，不需要 Redis。
- 判分回归：共享黄金集 `tests/golden/grading-shared.json` 同时被 Java `SharedGoldenGradingTest` 与学员端 `web/src/lib/local-engine/__tests__/grading-shared.test.ts` 读取；`GoldenGradingSetTest` 跑确定性判分用例；`-Dgolden.enabled=true` 才运行真实网关的 LLM 三层用例，未开启或网关不可达时整套跳过，跳过不等于通过。
- 黑盒套件见 `tests/blackbox/README.md`；它面向真实运行的后端，当前未接入 CI。
- 首次 `mvnw`/`corepack pnpm install` 会下载依赖，耗时取决于网络。

## 6. 常见错误

| 现象 | 原因 / 处理 |
|---|---|
| 编译报 `release version 25 not supported` / `invalid target release: 25` | 当前 `JAVA_HOME` 不是 JDK 25；切换 JDK 25 后重跑 |
| `Communications link failure` | MySQL 未就绪或端口不对；确认 `MySQL80` 服务、`application-local.yml` 的 URL 与账号 |
| `Access denied for user 'root'` | `application-local.yml` 的 root 密码不是本机 MySQL 的密码；先本地验证 |
| 端口 8080 / 5173 / 9527 被占用 | 停掉占用进程或用参数换端口（后端 `--server.port=`、学员端 `--port 5273`、管理端改 `vite.config.ts` 的 `server.port`） |
| Flyway `validate failed` / checksum mismatch | 已执行的迁移被修改；不要改历史迁移，新增 `V{n}__...`；注释修改导致 checksum 变化时按 `docs/BACKUP-RESTORE.md` §5 执行 repair |
| Hibernate `Schema-validation: missing table/column` | 实体与迁移不一致；改实体或新增迁移，禁止改成 `ddl-auto=update` |
| 登录返回 `40000`「请输入图形验证码」/「验证码错误或已过期」 | 图形验证码开启（默认）；前端重取验证码；脚本调用可带 `captchaId/captchaCode`，或在本机临时关闭 `yilian.security.captcha.enabled` |
| 登录 403 | CSRF 缺令牌或 Cookie 被拦；先 `GET /api/auth/csrf`，带 Cookie 与 `X-XSRF-TOKEN`；服务端返回 `40301` 表示 CSRF 失效 |
| 登录 401 | 用户名/密码错误或账号被禁用；`local` 默认密码是 `change-me-now`（既有本地库以 `application-local.yml` 为准） |
| 业务接口返回 `40303` | 账号仍是初始/重置口令（`passwordChanged=false`）；调用 `PUT /api/auth/password` 改密后重新登录 |
| 登录返回 `40305` | 账号已开启两步验证；带 `challengeToken` 调用 `POST /api/auth/login/totp` |
| `/api/auth/me` 401 | 未带 `Authorization: Bearer`、access token 已过期且 refresh 失败、或已登出 |
| `/api/auth/refresh` 401 | refresh Cookie 缺失/过期/已轮换/已登出；重新登录 |
| 访问 `/api/admin/**` 403 | 当前账号不是 `ADMIN`（服务端强制）；检查用户角色 |
| 管理端登录后请求失败 | 确认管理端 `corepack pnpm dev` 的 `/api` 代理指向本机 8080，且后端已启动；首次登录的强制改密需先用 API 完成 |
| 模型功能返回 `40400` / `40304` / `40306` | 分别表示未配置可用模型客户端 / 答疑未开启 / 月度预算已用尽；在管理端「模型」页配置或调整 |
| `prod` 启动报数据库/JWT/bootstrap/主密钥/占位符 | 补齐 `YILIAN_DB_*`、`YILIAN_JWT_SECRET`（≥32 字节、TTL 10–15 分钟）、`YILIAN_SECRET_MASTER_KEY`、`YILIAN_BOOTSTRAP_ADMIN_*`；密码至少 12 字符且不能是 `change-me-now` 或弱口令 |
| 未设置 profile 启动失败 | 必须显式 `--spring.profiles.active=local` 或 `prod`；项目没有默认 profile |
| `/actuator/health` 为 DOWN | 通常是 MySQL 不可达；Redis 健康指示器已关闭，Redis 故障只影响限流/缓存观测 |
| `ERR_PNPM_IGNORED_BUILDS` | pnpm 12 拦截构建脚本；确认在 `web/` 或 `admin/` 目录使用随仓库的 `pnpm-workspace.yaml`，不要在错误目录执行 |
| 管理端 `pnpm install` 失败 | 确认 Node ≥ 22.12、pnpm 12（`corepack pnpm`），并保留 `admin/pnpm-workspace.yaml` 与 `pnpm-lock.yaml` |

## 7. 常用环境变量

| 变量 | 说明 |
|---|---|
| `YILIAN_DB_URL` / `YILIAN_DB_USERNAME` / `YILIAN_DB_PASSWORD` / `YILIAN_DB_POOL_SIZE` | 数据库连接；`prod` 前三个必需 |
| `YILIAN_REDIS_HOST` / `YILIAN_REDIS_PORT` / `YILIAN_REDIS_PASSWORD` | Redis 连接（限流计数） |
| `YILIAN_JWT_SECRET` / `YILIAN_JWT_ACCESS_TTL` | JWT 签名密钥（`prod` 必需）与 access token TTL（10–15 分钟，默认 15m） |
| `YILIAN_SECRET_MASTER_KEY` | AES-256-GCM 主密钥（provider 密钥与 TOTP 密钥）；`prod` 缺失或占位值启动失败 |
| `YILIAN_BOOTSTRAP_ADMIN_ENABLED` / `_USERNAME` / `_PASSWORD` / `_RESET_PASSWORD` | bootstrap 管理员初始化与一次性重置 |
| `YILIAN_REGISTRATION_INVITE_REQUIRED` | 注册是否强制邀请码；`prod` 默认 true，`local` 默认 false |
| `YILIAN_SECURITY_CAPTCHA_ENABLED` | 登录/注册图形验证码开关，默认 true |
| `YILIAN_LLM_*` | legacy 单 provider 模型配置（`PROVIDER`、`BASE_URL`、`API_KEY`、`MODEL`、`TIMEOUT`）；也可在管理端配置 Provider 目录 |
| `YILIAN_LLM_KEY_<大写ID>` | Provider 目录条目的环境变量密钥（id 中连字符转下划线） |
| `YILIAN_ADMIN_DAY_ZONE` | 管理端日志日期筛选的日界时区，默认 `Asia/Shanghai` |
| `YILIAN_TEST_DB_*` / `YILIAN_TEST_DB_PASSWORD` | 测试库连接覆盖；CI 注入随机密码 |
