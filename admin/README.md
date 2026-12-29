# 译练管理端（`@yilian/admin`）

译练的后台管理端，独立于学员端 `web/`：独立依赖、独立构建，不 import `web/src` 的任何代码。已迁入全部管理页面：真实管理员登录 + 概览、用户、题库、题目、申诉、模型、出题、异常、运维、操作日志 10 个只读/写页面；旧 `web/` 的 `/admin` 路由与旧管理端实现已按迁移要求下线删除。

## 来源与许可证

| 项 | 值 |
| --- | --- |
| 模板 | Skyroc Admin 官方精简起手模板 `apps/admin`（不是 `admin-example` 演示应用） |
| 生成方式 | 官方脚手架 `create-skyroc@2.0.4`（npm，2026-08-30 发布）执行 `pnpm create skyroc --template admin` |
| 上游仓库 | <https://github.com/Ohh-889/skyroc>（默认分支 `master`，采用时头提交 `9fed7a343488cb50095456ce582b398d878c022c`） |
| 许可证 | MIT，Copyright (c) 2026 Ohh；全文见 `src/framework/LICENSE` |

`src/framework/` 是上游 `packages/web/admin` 运行时源码的拷贝（布局、主题、i18n、通知、运行时、UI），随脚手架资产一起分发，整体按 MIT 第三方代码保留：不做风格重构，只在必要处改了主题默认值与类型适配。应用自己的代码在 `src/framework/` 之外。

技术栈沿用模板：React 19、Vite 8、TanStack Router / Query、Jotai、Ant Design 6、UnoCSS、oxlint。

## 开始

前置：Node ≥ 22.12、pnpm ≥ 12（仓库用 Corepack 调用：`corepack pnpm …`，且需在 `admin/` 目录内执行）。后端在本机 `8080`。

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm dev          # http://127.0.0.1:9527 ，开发服务器把同源 /api 与 /actuator 转发到 8080
```

开发态走同源 `/api` 代理而不是模板的前缀代理：refresh Cookie 带 `Path=/api/auth`，请求路径必须保持 `/api/...` 才会带上它。生产态同样使用同源 `/api`，由反向代理转发（见 `AGENTS.md` §3.5）。

## 验证命令

| 命令 | 说明 |
| --- | --- |
| `corepack pnpm typecheck` | `tsc --noEmit` |
| `corepack pnpm lint` | oxlint；只检查一方代码（`src/framework/` 与依赖不参与） |
| `corepack pnpm test` | vitest（jsdom）：结构守卫、认证与会话、9 个管理页与操作日志页、主题、公共工具/API 契约 |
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
│  └─ theme.ts              # 「稿纸与朱笔」色板与字体栈
├─ vite.config.ts           # 同源 /api 代理
└─ vitest.config.ts
```

## 与后端的契约

全部按 `docs/API.md`，不自造字段：

- 登录：`GET /api/auth/captcha-image` → `POST /api/auth/login`（带 `captchaId` / `captchaCode`）；密码正确但开启两步验证时返回 `40305` 与 `challengeToken`，再走 `POST /api/auth/login/totp`。
- 会话：access token **只存模块内存**，刷新页面即丢失，由 HttpOnly refresh Cookie 经 `POST /api/auth/refresh` 换新；非 GET 请求带 `X-XSRF-TOKEN`，遇 `40301` 换新令牌重试一次。
- 登出：`POST /api/auth/logout` 吊销该用户全部 refresh 会话，之后才清本地态。
- 当前用户：`GET /api/auth/me`；非 `ADMIN` 角色进 403（只是界面分流，权限在服务端强制）。
- 操作日志：`GET /api/admin/audit-logs`，参数 `page` / `size` / `keyword` / `module` / `from` / `to`，响应 `PageResponse<AdminAuditLogView>`。
- 其余管理页按 `docs/API.md` §5.4–§5.8、§8.1–§8.23 对接：用户/邀请码/原文/导出、题库/题目/导入、申诉终审、LLM 配置/Provider/用量/Prompt、AI 出题导入、异常日志、概览、会话与限流。用户导出为裸 JSON 例外、导入预览走 multipart、会话吊销 DELETE 带 `{reason}`、LLM 配置为状态型 PUT。

Zod schema 在 `src/service/api/` 内独立维护（不从 `web/src` 引用）；契约变化时以 `docs/API.md` 为单一事实源同步修改。

## 相对模板的改动

- 删除：演示账号与 `code-login` / `register` / `reset-pwd` 页、localStorage 持久化 token、apifox mock 地址与硬编码令牌、动态路由拉取、演示首页。
- 主题：默认主色改为朱红 `#b23a2e`、布局底色纸色 `#f6f2e9`、正文墨色 `#1c1b18`，正文使用衬线字体栈，等宽内容使用等宽栈（与学员端同一套视觉语言）。
- `@tanstack/react-router` 与其 devtools 钉为 `1.140.0`：模板发布时的受测版本；浮动范围解析到 1.172 时 `src/framework/layouts/modules/AdminContent.tsx` 会报 `__store` 类型错误。
- 新增测试链（模板没有）：vitest、jsdom、Testing Library、`@vitejs/plugin-react`；Testing Library 与学员端同版本，vitest 5 / jsdom 31 / `@vitejs/plugin-react` 6 随管理端的 Vite 8 / TypeScript 7 选用更高主版本。
- 去掉模板里与本项目无关的工程脚本及其依赖（`@skyroc/scripts` 的 `sa` 命令、未被 oxlint 引用的 eslint 插件与 `@unocss/eslint-config`）。

## 明确不做

- 不迁 FSRS 管理界面，不接真实 AI 出题模型（出题页示例生成保留标注为演示，不调用模型）。
- 旧 `web/` `/admin` 已下线删除，不再提供回退入口；旧页面中的题库难度配置、运维备份/判分版本等演示区块保留为显式标注的演示，不伪造后端接口。
- 不沿用模板的前端权限菜单；菜单按静态路由元数据生成 10 项，角色权限仍由服务端 `/api/admin/**` 强制。
- 不写死凭据、不关闭验证码或两步验证、不提供 mock 开关。
