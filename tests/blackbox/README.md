# 黑盒 API 功能套件

面向运行中后端的纯黑盒 HTTP 套件（Python 标准库，无必需第三方依赖；`Pillow` 可选，仅用于生成验证码放大图，缺失时自动跳过）：直接打真实端点，断言状态码、业务码、响应形状、鉴权矩阵与错误信封，不读服务端代码、不连数据库。

## 目的

- 用真实 HTTP 覆盖登录 → 答题 → 判分 → 复习主链路，以及管理端读写、2FA、导出/删号与运维端点。
- 作为接口级测试之外的回归网：契约文档改了、实现漂移了，套件先红。
- 双模式适配不同环境：本机常驻实例（验证码开）走人工读图；临时实例（验证码关）全自动跑，不需要人参与。

## 套件清单

| 文件 | 覆盖 |
|---|---|
| `blackbox-lib.py` | HTTP/CSRF 握手、自签 JWT（读取本机开发密钥）、验证码三模式、用例注册与汇总、节流 |
| `blackbox-runner.py` | 按序执行多套件、聚合报告与缺陷 |
| `blackbox-01-auth.py` | 鉴权流：csrf/captcha、login、refresh/logout、register、强制改密与改密 |
| `blackbox-02-practice.py` | 练习流：next 参数矩阵、attempts 幂等、review/统计 |
| `blackbox-03-admin.py` | 管理端：users/审计/异常/题库/导入/FSRS/overview/invites/generation |
| `blackbox-04-security.py` | 安全面：鉴权矩阵、注入、XSS 回显、CSRF、安全响应头 |
| `blackbox-05-envelope.py` | 错误信封一致性：404/405/415/坏 JSON |
| `blackbox-06-new-endpoints.py` | 扩展端点：原文查看、用户练习记录、单用户导出、运维会话/限流、2FA、自助导出/删号 |

## 前置

- 本机 MySQL 与 Redis 已运行。
- 服务端以 `local` profile 启动，且 `server/config/application-local.yml` 存在（套件运行时读取其中的本机开发 JWT 密钥；密钥不落进套件产物）。
- 已知测试账号 `smoketest01` 存在（套件 1 会改密后还原）；空库先导入 `fixtures/seed-fixtures.sql`。
- 套件 6 自建一次性账号（管理员邀请码 → 注册），结束态软删；重复运行不会累积账号。
- 运行环境有 `python`（3.10+）；在仓库根目录执行命令。

## 服务端启动

读图模式（验证码开启，本机常驻实例口径）：

```bash
cd server && ./mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local" "-Dspring-boot.run.arguments=--spring.config.additional-location=optional:file:./config/"
```

免验证码模式（临时实例，供自动化全量跑；示例端口 8081）：

```bash
cd server && ./mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local" "-Dspring-boot.run.arguments=--server.port=8081 --yilian.security.captcha.enabled=false --spring.config.additional-location=optional:file:./config/"
```

启动后确认 `GET http://localhost:8081/actuator/health` 返回 200 再跑套件。

## 用法

全量（默认 auto：探 `GET /api/auth/captcha-image` 的 `enabled` 自动分流）：

```bash
python -I tests/blackbox/blackbox-runner.py --captcha=auto
```

指定目标实例（例如临时 8081）：

```bash
python -I tests/blackbox/blackbox-runner.py --captcha=auto --base http://localhost:8081
```

只跑某个套件（套件序号 1–6，逗号分隔）：

```bash
python -I tests/blackbox/blackbox-runner.py --suites 1 --captcha=manual
```

验证码模式：

- `auto`（默认）：先探服务端开关；开 → `manual`，关 → `off`。
- `manual`：登录/注册前拉取图形码挑战，PNG 落盘 `tests/blackbox/artifacts/recheck-captcha/pending-<captchaId>.png`（`Pillow` 可用时另存 `pending-<captchaId>-big.png` 放大灰度图）；操作员读图后把 4 位码写入同目录 `answer-<captchaId>.txt`，套件轮询到即继续并清理落盘文件。读码超时的用例标记 `SKIP`（原因 `captcha_manual_unread`），不计 PASS 也不计 FAIL。
- `off`：请求体不带 `captchaId`/`captchaCode`；依赖图形码前置的负例（缺码/错码 40000）标记 `SKIP`，原因为 `captcha_off`，不计 FAIL。

## 产物

全部落在 gitignored 目录：

| 路径 | 内容 |
|---|---|
| `artifacts/blackbox-results.json` | 逐例结果（PASS/SKIP/FAIL、期望、实际、复现请求快照） |
| `artifacts/blackbox-report.md` | 套件汇总与用例明细（含 SKIP 原因） |
| `artifacts/blackbox-defects.md` | FAIL 缺陷登记（复现 curl、期望 vs 实际、严重度） |
| `artifacts/recheck-captcha/` | 人工读图的落盘 PNG 与 answer 文件（消费后清理） |
| `logs/` | 本机临时实例日志（如 `server-8081.log`） |

汇总行形如 `PASS x / SKIP y / FAIL z`；SKIP 必须带原因，避免「没测」被当成「测过」。

## CI 现状

当前 `.github/workflows/ci.yml` 只运行服务端单测/集成测试与格式校验、学员端构建/测试/注释检查/Biome 检查，未运行本黑盒套件。套件定位为本地或发布前对真实后端的回归网；接入 CI 需另行配置测试服务端启动与夹具初始化。

## 账号与副作用

- 套件 1 修改 `smoketest01` 密码后还原；套件 3 新建的题库/句子保留为软删或演示素材，不硬删。
- 套件 6 的账号在结束态软删（已删账号重复删号返回 40900），学习记录按产品规则 append-only 保留。
- 写请求按场景节流（login/register ≥13s，attempt ≥1.7s），避免限流 429 干扰功能断言；跑全量约数分钟。

## 本机前提夹具（空库演示数据）

全新库（迁移已执行但无演示数据）跑套件前先导入 `fixtures/seed-fixtures.sql`：补 FSRS GLOBAL ACTIVE 权重、演示题库/句子与 `smoketest01` 账号。脚本幂等（`NOT EXISTS`/`INSERT IGNORE`），重复执行安全：

```bash
mysql --default-character-set=utf8mb4 -uroot -p -D yilian < tests/blackbox/fixtures/seed-fixtures.sql
```

夹具仅用于 `local`：`smoketest01` 的固定 bcrypt 哈希对应套件演示口令 `Smoke#2026x`，禁止复用到其他环境；不要与 `localdemo` 种子混用（两者都会写 users id=2 与 id=1 的句子版本行，冲突后夹具语句会被 `IGNORE` 跳过）。

套件 6 自建一次性账号（邀请码注册），结束态软删；套件 1 依赖 `smoketest01`，其注册用例产生的账号也在结束前软删。
