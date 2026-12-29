# 注释规范（项目）

> 本文件是 `code-comment-standard` 的项目级规则，供 skill 从仓库根目录自动探测。未写明处按通用默认执行。主要依据：`AGENTS.md` §3.2、`docs/NAMING.md`、`scripts/check-comments.mjs`、`server/config/checkstyle/checkstyle.xml`。

## 适用范围

`server/src/main/java/**/*.java`、`server/src/test/java/**/*.java`（Checkstyle 含测试源）、`web/src/**/*.{ts,tsx}`、`server/src/main/resources/db/migration/*.sql`。适用于新增或修改代码的注释书写；不含生成脚本、第三方文件、许可证头与工具指令。管理端 `admin/src` 按同一风格书写，当前机器初筛脚本不扫描该目录。

## 与通用默认的差异

- **语言（补充）**：注释、Javadoc、TSDoc 一律用中文，说明做什么与为什么；标识符、错误码、日志字段名保持英文。
- **A1 公共 API（补充）**：公共类型与公共方法使用多行 `/** ... */` 块注释；Java 方法写 `@param` / `@return`，前端导出函数写 `@param` / `@returns`；不要用 `//` 代替 API 文档。名称已足够说明且无参数、无返回时，摘要可以省略；标签槽位仍要填写具体语义（约束、边界、真实异常），不写空占位。无参数删 `@param` 行，无返回值删 `@return` / `@returns` 行。
- **A3 Java 形参名（与通用默认的 Java 适配一致）**：`@param <形参名> <语义>`，形参名与签名逐字一致、顺序一致；语义自解释时只写约束或边界，不复述参数名。
- **私有成员与方法体**：不额外要求块注释；仅在公共契约需要或用户明确要求补方法体注释时，在非显然的约束、边界、取舍处写一句 `//`，不逐行复述。测试代码的意图说明沿用项目既有测试风格。
- **禁词（补充）**：除通用铁律 1 外，项目禁止在注释中出现以下过程性引用，完整词表以 `scripts/check-comments.mjs` 与 `server/config/checkstyle/checkstyle.xml` 为准：
  - 批次号（`0XX` / `0XXB` / `0XX-a` / `0XXX` 形态，测试标题的 `0XX` 前缀同样禁止）；
  - 里程碑 / 路线图编号（`M0`–`M9`，后接中文或括号）；
  - 过程条目号（`DEF-xx`、`A-0x`、`F-0x`、`R1-x`、`R2-x` 等）与过程类词汇（轮次、轮巡、预披露、隔离审查、巡检、审查、冒烟、消缺、遗留登记等，完整词表以 `scripts/check-comments.mjs` 与 Checkstyle 为准）；
  - 运行过程引用（`browser-smoke`、`waveN`、首轮/二轮/三轮/第 N 轮等，具体模式见脚本词表）；
  - 指示来源（任务书、计划文件、`next-session-prompt`、`pending-YYYYMMDD`、主人等）；
  - gitignored 文档引用（`docs/plans/`、`docs/retro/`、`docs/analysis/`）与缺口台账、`已在 API §…`、`文档化到 API §…`、`见 docs/` 式登记引用（具体模式见脚本词表）；
  - 阶段词（计划口吻如后续接入、端点就绪后、先给入口；领域内表示导入批次的词不在禁列，完整模式见脚本词表）；
  - 风险披露旁白（已知限制、如实标注/描述、登记在/于、已在…登记）；
  - mock 对照旁白（mock 漂移、mock 同款、与 mock 一致/同款/同文案等；直接写设计事实）。
- **白名单与测试标签**：机器规则放行 `[AC-x]` 测试标签（匹配前整行剥除该标签，不属于注释说明内容）、`DATA-MODEL §` / `PRD §` / `API.md §` / `AGENTS §` 等仓内契约章节指针与 `D-xxx` 设计决策号（数字模式的负向后顾排除）；这些白名单仅表示 lint 不拦截，不构成新增注释引用文档章节或过程编号的许可，细节应写在设计文档或提交说明中。

## 参考实现

- Java：`server/src/main/java/io/github/codejinxz/yilian/modules/practice/dao/LlmUsageDao.java`（中文摘要、`@param` 形参名与具体语义、`@return`）。
- 前端：`web/src/lib/api.ts` 与 `admin/src/service/api/users/api.ts` 的导出函数（`@param` 与 `@returns`）。
- 迁移 SQL：`server/src/main/resources/db/migration/` 中现有脚本头部的 `--` 中文说明，解释迁移目的与约束，不复述语句。

## 例外与出处

- 自定义例外：无。
- 项目契约指定的豁免：生成脚本、第三方文件、许可证头与工具指令（如 `biome-ignore` 规则名）按 `AGENTS.md` §3.2 不按本规范改写。
- 测试标签 `[AC-x]` 是机器白名单，不属于注释说明内容，可保留在测试标题或注释中，不计入过程性引用。

## 机器初筛（可选）

- JS/TS 与 Flyway SQL：在仓库根或 `web/` 执行 `corepack pnpm --dir web check:comments`（调用 `scripts/check-comments.mjs`），扫描 `web/src` 与 `server/src/main/resources/db/migration` 的注释，并检查测试标题批次前缀。
- Java：后端构建 `.\mvnw.cmd test` 的 validate 阶段运行 Checkstyle（含测试源），规则见 `server/config/checkstyle/checkstyle.xml`。
- `code-comment-standard` 自带的 `comment_lint.py` / `.js` / `.mjs` 可补充初筛；脚本不读本文件、不判语义，退出码 0 不代表注释合格，也不作为独立 pass/fail 门禁。
