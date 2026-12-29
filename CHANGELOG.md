# 变更日志

本文件记录面向使用者的当前能力与版本摘要；实现细节以仓库当前代码、接口契约与测试为准。

## 0.3.0（当前）

### 学员端

- 三题定级（可跳过，不贴等级标签）、语块填空与整句翻译、本地判分、三级提示阶梯、改对才过与「看答案，记为学习中」。
- 批注带考点标签；支持「不认同」排除错题、申诉两级流程、已判分提交的模型复核（append-only，不改首判与排程）。
- FSRS-6 复习调度、到期复习队列、积压降载与顺延、错题本、今日启动台、统计分析（连续天数、累计句数、14 天趋势、错误考点）。
- 游客本地引擎（IndexedDB，零网络写请求）、离线队列与联网补交、游客记录批量迁入账号；登录用户由服务端承担练习/复习/统计。
- 邀请码注册、双 token 会话（access 仅存内存 + HttpOnly refresh Cookie）、图形验证码、TOTP 两步验证、本人数据导出、自助删号（30 天冷静期后匿名化）。
- 题目答疑「问一问」、模型复核、申诉 AI 初裁；三态门禁与失败固定文案降级。
- 设置：批改方式与仅本地偏好、每日目标、评分标准、提醒、时区、主题、快捷键、本地数据导出与同步入口；PWA Service Worker 与移动端键盘避让。

### 管理端（独立应用 `admin/`）

- 基于 Skyroc Admin 精简模板的独立管理端，拥有真实管理员登录（图形验证码、TOTP 第二步、refresh Cookie 静默续签、CSRF）与 10 个页面：概览、用户、题库、题目、申诉、模型、出题、异常、运维、操作日志。
- 服务端强制 `/api/admin/**` 的 `ROLE_ADMIN`；操作日志与审计、查看作答原文需原因、单用户导出、软删用户、重置密码与 2FA、邀请码管理。
- 模型配置：LLM 开关与配置、多 Provider 目录（OpenAI Chat / OpenAI Responses / Anthropic Messages，密钥写-only 加密入库）、Prompt 版本登记与激活、本月用量与预算护栏。
- 申诉人工终审（理由必填并审计）；出题 JSON 导入与批次回滚；异常日志与会话/限流运维视图。
- 明确边界：不含 FSRS 管理界面；出题示例生成不调用真实模型；难度配置、备份恢复与判分版本为显式标注的演示区。

### 服务端与安全

- 题库/题目管理与文件导入 preview → commit/rollback、指纹去重、行级错误预览。
- 判分与答题记录 append-only，绑定 normalizer / rubric / prompt / model 版本；幂等以数据库唯一约束兜底。
- API 密钥与 TOTP 密钥经 AES-256-GCM 加密入库，主密钥只来自环境变量 `YILIAN_SECRET_MASTER_KEY`；prod 缺失或占位值启动失败。
- 登录与匿名读限流、安全响应头、统一 `ApiResponse` 信封、`@OperationLog` 审计、按月分区 `error_log`、结构化 JSON 日志（仅 prod）。
- 自助删号 30 天冷静期与定时匿名化；备份/恢复脚本与 runbook。

### 工程

- 仓库三端结构：`server/`（Java 25 / Spring Boot 4.1.2 / MySQL 8 / Redis / Flyway / JPA + MyBatis）、`web/`（学员端 React PWA）、`admin/`（独立管理端，不引用 `web/src`）。
- 后端 JaCoCo 覆盖率门禁、Checkstyle、google-java-format；学员端 Biome、注释检查、Vitest；管理端 oxlint、TypeScript 检查、Vitest；CI 覆盖后端与学员端门禁。
- 双端共享判分黄金集（`tests/golden/grading-shared.json`）与黑盒 API 套件（`tests/blackbox/`）。

## 0.2.0

- 服务端练习主链路：提交判分、幂等、错题、申诉/不认同、FSRS 排程与复习队列、统计接口、游客记录迁入。
- 导入 preview → commit/rollback 状态机、行级校验与指纹去重。
- 学员端数据源分流：登录用户走服务端接口，游客继续使用本地引擎；注册/登录后自动迁移本机记录。
- 管理端接口补齐：用户与邀请码、审计与异常日志、题库/题目/导入、模型配置、申诉终审、运维。

## 0.1.0

- 后端骨架与 Flyway 基线：账号认证（双 token、CSRF、邀请码注册）、统一响应信封、审计、幂等、限流、`error_log`、题库只读接口。
- 学员端：游客免登录的三题定级 → 今日 → 练习 → 复习 → 统计本地闭环、IndexedDB 本地引擎、PWA。
- 管理端初始单页演示（已由独立 `admin/` 应用取代）。
