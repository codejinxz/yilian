# 贡献指南

## 分支与提交

- trunk-based：只保留 `main`；实验用短生命周期分支，合并后立即删除。
- 提交信息遵循 Conventional Commits：`feat:` / `fix:` / `docs:` / `refactor:` / `test:` / `chore:`，标题一行，正文可选。
- 不提交生成物、密钥、IDE 配置；`server/config/application-local.yml` 与本地配置目录已被忽略。

## 开发流程

1. 先读 [AGENTS.md](AGENTS.md)（项目契约、红线与完成定义）与 [docs/PRD.md](docs/PRD.md)（产品需求与验收标准）。
2. 改行为先改文档：同步更新 PRD、`docs/API.md`、`docs/DATA-MODEL.md` 等受影响的现行文档，再改实现。
3. 动手前说明影响面：涉及哪些表、接口、兼容性与验证方式。
4. 小步提交，单次改动能独立回滚；完成后同步验收清单与文档。
5. 新增、替换或删除依赖须说明解决什么问题、替代方案、维护状态与影响，并取得确认。

## 本地验证（提交前必须全绿）

前置工具与首次配置见 [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md)：JDK 25、Node.js 24、pnpm 12（Corepack）、MySQL 8、Redis。

```powershell
# 后端（本机 MySQL 已运行；测试连接独立库 yilian_test，不读写开发库 yilian）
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

# 提交前检查
git diff --check
```

- 后端测试口令口径与常见启动错误见 [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md)。
- 黑盒 API 套件位于 `tests/blackbox/`，运行方式见 [tests/blackbox/README.md](tests/blackbox/README.md)。
- 共享判分黄金集 `tests/golden/grading-shared.json` 同时被后端与学员端测试读取，修改时需双端同时验证。
- 后端格式化可用 `.\server\mvnw.cmd fmt:format`；学员端可用 `corepack pnpm biome:write`。

## 代码规范

- 后端：分层固定为 `controller` → `service`（接口）→ `service.impl`（`*Impl`）→ `dao`；包结构与命名见 [docs/NAMING.md](docs/NAMING.md)；Java 使用 google-java-format（AOSP 风格）与 Checkstyle；事务与 SQL 遵循 [sql-profile.md](sql-profile.md)。
- 前端：学员端使用 Biome 与 TypeScript，管理端使用 oxlint 与 TypeScript；样式与视觉语言保持「稿纸与朱笔」。
- 注释：后端 Javadoc、前端 TSDoc 与迁移 SQL 注释按 [comment-style.md](comment-style.md) 执行，学员端注释检查由 `corepack pnpm check:comments` 执行。
- 迁移：Flyway 顺序追加，已应用迁移不改写；迁移前按 [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md) 留存可恢复快照。

## 报告问题

安全类问题见 [SECURITY.md](SECURITY.md)；其他问题请附复现步骤、期望/实际行为与环境信息。
