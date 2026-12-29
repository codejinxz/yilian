# 译练管理端（`@yilian/admin`）

译练的后台管理端，独立于学员端 `web/`：独立依赖、独立构建，不 import `web/src` 的任何代码。当前提供真实管理员登录与 10 个管理页面：概览、用户、题库、题目、申诉、模型、出题、异常、运维、操作日志。旧 `web/` 中的 `/admin` 路由与旧管理端实现已删除，学员端只保留学员功能。

## 来源与许可证

| 项 | 值 |
| --- | --- |
| 模板 | Skyroc Admin 官方精简起手模板 `apps/admin`（不是 `admin-example` 演示应用） |
| 生成方式 | 官方脚手架 `create-skyroc@2.0.4`（npm，2026-08-30 发布）执行 `pnpm create skyroc --template admin` |
| 上游仓库 | <https://github.com/Ohh-889/skyroc>（默认分支 `master`，采用时头提交 `9fed7a343488cb50095456ce582b398d878c022c`） |
| 许可证 | MIT，Copyright (c) 2026 Ohh；全文见 `src/framework/LICENSE` |

`src/framework/` 是上游 `packages/web/admin` 运行时源码的拷贝（布局、主题、i18n、通知、运行时、UI），随脚手架资产一起分发，整体按 MIT 第三方代码保留：不做风格重构，只在必要处改了主题默认值与类型适配。应用自己的代码在 `src/framework/` 之外。

技术栈沿用模板：React 19、Vite 8、TypeScript 7、TanStack Router 1.140 / Query、Jotai、Ant Design 6、UnoCSS、Zod、oxlint；测试使用 Vitest、jsdom 与 Testing Library。

## 开始

前置：Node ≥ 22.12、pnpm ≥ 12（仓库用 Corepack 调用：`corepack pnpm …`，且在 `admin/` 目录内执行）。后端在本机 `8080`。

```bash
cd admin
corepack pnpm install --frozen-lockfile
corepack pnpm dev          # http://127.0.0.1:9527 ，开发服务器把同源 /api 与 /actuator 转发到 8080
```

开发态走同源 `/api` 代理而不是模板的前缀代理：refresh Cookie 带 `Path=/api/auth`，请求路径必须保持 `/api/...` 才会带上它。生产态同样使用同源 `/api`，由反向代理转发（见 `AGENTS.md` §3.5）。首页 `/` 按登录态跳转到 `/overview` 或 `/login`，登录后的默认路由由 `VITE_ROUTE_HOME=/overview` 指定。

## 路由与页面

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `/login` | 登录 | 图形验证码 + 密码；已开启 TOTP 的账号走 `40305` 挑战后输入 8 位验证码或一次性恢复码 |
| `/overview` | 概览 | 指标卡、近 7 天活跃、待处理、最近活动、权限边界 |
| `/users` | 用户 | 用户检索与筛选、详情抽屉、角色/启停、重置密码、重置两步验证、单用户导出、查看作答原文（需原因并审计）、软删、邀请码管理 |
| `/banks` | 题库 | 题库新建/编辑/启停/软删、抽屉题目管理、导入 preview → commit/rollback；难度配置为本地演示区 |
| `/sentences` | 题目 | 跨题库筛选分页、批量停用/启用/移动/软删、回收站恢复、行内编辑 |
| `/appeals` | 申诉 | 查看 AI 初裁意见、人工终审（理由必填并审计） |
| `/models` | 模型 | 答疑 LLM 配置、Provider 目录、Prompt 版本治理、本月用量与预算护栏 |
| `/generation` | 出题 | 出题需求与 Prompt 预览、粘贴 JSON 校验导入、最近批次回滚 |
| `/errors` | 异常 | 错误日志检索与详情 |
| `/ops` | 运维 | refresh 会话分页与吊销、限流计数投影；备份恢复与判分版本为演示区 |
| `/audit-logs` | 操作日志 | 关键字、模块、时间范围检索与分页 |

## 验证命令

| 命令 | 说明 |
| --- | --- |
| `corepack pnpm typecheck` | `tsc --noEmit --skipLibCheck` |
| `corepack pnpm lint` | oxlint；只检查一方代码（`src/framework/` 与依赖不参与） |
| `corepack pnpm test` | vitest（jsdom）：结构守卫、认证与会话、10 个管理页、主题、公共工具与 API 契约 |
| `corepack pnpm build` | 生产构建（`--mode prod`） |

`lint` 会留下 9 条 `react/only-export-components` 警告：TanStack 文件路由把 `Route` 与页面组件放在同一文件，这是模板既有的写法，不影响退出码。

## 目录

```
admin/
├─ src/
│  ├─ framework/            # Skyroc 运行时（MIT 第三方代码，含 LICENSE）
│  ├─ features/
│  │  ├─ auth/              # 内存 token、CSRF、会话续签与冷启动恢复、登录面板
│  │  ├─ admin-shared/      # ReasonDialog、PageError、格式化/标签/时间范围工具
│  │  ├─ overview/ users/ banks/ sentences/ appeals/ models/ generation/ errors/ ops/ audit-logs/
│  │  ├─ antd/ router/ menus/ effects/
│  ├─ pages/                # 文件路由：(auth)/login、(admin)/<10 个管理页>、(errors)
│  ├─ service/              # 请求层：api-error / http（认证端点直连）/ request（业务请求）/ adapter
│  │  └─ api/               # auth、common 与 10 个管理页面域的契约 schema 与请求函数
│  ├─ test/                 # 测试基础设施与结构 / 主题守卫
│  └─ theme.ts              # 官方默认主题的生产覆盖项
├─ vite.config.ts           # 同源 /api 代理
└─ vitest.config.ts
```

## 与后端的契约

全部按 `docs/API.md`，不自造字段：

- 登录：`GET /api/auth/captcha-image` → `POST /api/auth/login`（带 `captchaId` / `captchaCode`）；密码正确但开启两步验证时返回 `40305` 与 `challengeToken`，再走 `POST /api/auth/login/totp`。
- 会话：access token **只存模块内存**，刷新页面即丢失，由 HttpOnly refresh Cookie 经 `POST /api/auth/refresh` 换新；非 GET 请求带 `X-XSRF-TOKEN`，遇 `40301` 换新令牌重试一次。
- 登出：`POST /api/auth/logout` 吊销该用户全部 refresh 会话，之后才清本地态。
- 当前用户：`GET /api/auth/me`；非 `ADMIN` 角色进 403（只是界面分流，权限在服务端强制）。
- 管理端接口：用户与邀请码、作答原文与单用户导出、题库/题目/导入、申诉终审、LLM 配置/Provider/用量/Prompt、AI 出题导入、异常日志、概览、操作日志、会话与限流。用户导出为裸 JSON 例外、导入预览走 multipart、会话吊销 DELETE 带 `{reason}`、LLM 配置为状态型 PUT。

Zod schema 在 `src/service/api/` 内独立维护（不从 `web/src` 引用）；契约变化时以 `docs/API.md` 为单一事实源同步修改。

## 相对模板的定制

- 删除：演示账号与 `code-login` / `register` / `reset-pwd` 页、localStorage 持久化 token、apifox mock 地址与硬编码令牌、动态路由拉取、演示首页。
- 主题：保持 Skyroc Admin 官方默认外观（主色 `#646cff`、官方浅/暗色令牌、系统无衬线字体与官方登录页波纹），仅保留译练品牌标题与菜单；不再叠加稿纸与朱笔定制。
- `@tanstack/react-router` 与对应 devtools 钉为 `1.140.0`：模板发布时的受测版本；浮动范围解析到 1.172 时 `src/framework/layouts/modules/AdminContent.tsx` 会报 `__store` 类型错误。
- 测试链：vitest、jsdom、Testing Library、`@vitejs/plugin-react`；Testing Library 与学员端同版本，vitest 5 / jsdom 31 / `@vitejs/plugin-react` 6 随管理端的 Vite 8 / TypeScript 7 选用更高主版本。
- 去掉模板里与本项目无关的工程脚本及其依赖（`@skyroc/scripts` 的 `sa` 命令、未被 oxlint 引用的 eslint 插件与 `@unocss/eslint-config`）。
- 菜单按静态路由元数据生成 10 项；角色分流使用 `VITE_STATIC_SUPER_ROLE=ADMIN`，服务端仍强制校验 `/api/admin/**` 的 `ROLE_ADMIN`。

## 明确边界

- 不提供 FSRS 管理界面；后端有 FSRS 参数优化与启用接口，管理端不含对应页面。
- 出题页「用当前模型生成」只填入固定示例并明确标注，不调用真实模型；JSON 导入与批次回滚走真实接口。
- 题库页难度配置为本地演示区（刷新后恢复，不调用服务端接口）；运维页备份恢复与判分版本为明确标注的静态演示区，不改真实数据。
- 模型页的 AI 功能清单与任务路由为只读规划展示，不发起接口请求；题目答疑实际状态以「答疑 LLM」卡与 Provider 配置为准。
- 不沿用模板的前端权限菜单，不写死凭据、不关闭验证码或两步验证、不提供 mock 登录开关。
- 旧 `web/` 的 `/admin` 路由已删除，不再提供回退入口；学员端与本站各自登录、各自保持会话。
