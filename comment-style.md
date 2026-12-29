# 注释规范（项目）

> 本文件是 `code-comment-standard` 的项目级规则，供 skill 从仓库根目录自动探测。未写明处按通用默认执行。主要依据：`AGENTS.md` §3.2、`docs/NAMING.md`、`scripts/check-comments.mjs`、`server/config/checkstyle/checkstyle.xml`。

## 适用范围

`server/src/main/java/**/*.java`、`server/src/test/java/**/*.java`（Checkstyle 含测试源）、`web/src/**/*.{ts,tsx}`、`server/src/main/resources/db/migration/*.sql`。适用于新增或修改代码的注释书写，以及存量注释清理；不含生成脚本、第三方文件、许可证头与工具指令。

## 与通用默认的差异

- **语言（补充）**：注释、Javadoc、TSDoc 一律用中文，说明做什么与为什么；标识符、错误码、日志字段名保持英文。
- **A1 公共 API（补充）**：公共类型与公共方法使用多行 `/** ... */` 块注释；Java 方法写 `@param` / `@return`，前端导出函数写 `@param` / `@returns`；不要用 `//` 代替 API 文档。名称已足够说明且无参数、无返回时，摘要可以省略；标签槽位仍要填写具体语义（约束、边界、真实异常），不写空占位。无参数删 `@param` 行，无返回值删 `@return` / `@returns` 行。
- **A3 Java 形参名（与通用默认的 Java 适配一致）**：`@param <形参名> <语义>`，形参名与签名逐字一致、顺序一致；语义自解释时只写约束或边界，不复述参数名。
- **私有成员与方法体**：不额外要求块注释；仅在公共契约需要或用户明确要求补方法体注释时，在非显然的约束、边界、取舍处写一句 `//`，不逐行复述。测试代码的意图说明沿用项目既有测试风格。
- **禁词（补充）**：除通用铁律 1 外，项目禁止在注释中出现批次号、里程碑编号、评审轮次或条目号、评审/巡检/冒烟过程词、指示来源、gitignored 文档引用（`docs/plans/`、`docs/retro/`、`docs/analysis/`）、阶段词、mock 对照旁白与登记式旁白；完整词表以 `scripts/check-comments.mjs` 与 `server/config/checkstyle/checkstyle.xml` 为准。
- **契约章节号**：项目 lint 的白名单目前仍放行 `DATA-MODEL §`、`PRD §`、`API.md §`、`AGENTS §` 等存量章节指针，但这不是新增注释的许可。新增注释按通用铁律 1 不写需求或设计文档章节号，细节放在设计文档或提交说明里；存量清理时不顺手改写仍被项目明确要求的章节指针，是否清理由单独任务决定。

## 参考实现

- Java：`server/src/main/java/io/github/codejinxz/yilian/modules/practice/dao/LlmUsageDao.java`（中文摘要、`@param` 形参名与具体语义、`@return`）。
- 前端：`admin/src/service/api/users/api.ts` 的导出函数（`@param` 与 `@returns`；学员端参考 `web/src/lib/api.ts`）。
- 迁移 SQL：`server/src/main/resources/db/migration/` 中现有脚本头部的 `--` 中文说明，解释迁移目的与约束，不复述语句。

## 例外与出处

- 自定义例外：无。
- 项目契约指定的豁免：生成脚本、第三方文件、许可证头与工具指令（如 `biome-ignore` 规则名）按 `AGENTS.md` §3.2 不按本规范改写。
- 测试标签 `[AC-x]` 是机器白名单，不属于注释说明内容，可保留在测试标题或注释中，不计入过程性引用。

## 机器初筛（可选）

- JS/TS 与 Flyway SQL：在仓库根执行 `pnpm --dir web check:comments`（调用 `scripts/check-comments.mjs`），扫描 `web/src` 与 `server/src/main/resources/db/migration` 的注释。
- Java：后端构建 `mvnw test` 的 validate 阶段运行 Checkstyle（含测试源），规则见 `server/config/checkstyle/checkstyle.xml`。
- `code-comment-standard` 自带的 `comment_lint.py` / `.js` / `.mjs` 可补充初筛；脚本不读本文件、不判语义，退出码 0 不代表注释合格，也不作为独立 pass/fail 门禁。
