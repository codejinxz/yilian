import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// 以本文件在磁盘上的位置定位 src 与仓库根，不依赖 vitest 的工作目录。
const SRC = resolve(__dirname, "..");
const REPO = resolve(SRC, "..", "..");

/** 目标结构的锚点文件：这些路径都在，说明蓝图里的落位没有回退。 */
const ANCHORS = [
  "App.tsx",
  "router/index.tsx",
  "layouts/AppShell.tsx",
  "layouts/__tests__/command-palette.test.tsx",
  "store/session.ts",
  "store/settings.ts",
  "utils/cn.ts",
  "utils/format.ts",
  "utils/due-calendar.ts",
  "features/admin/api.ts",
  "features/admin/schemas.ts",
  "features/admin/pages/BanksPage.tsx",
  "features/auth/api.ts",
  "features/auth/schemas.ts",
  "features/auth/pages/LoginPage.tsx",
  "features/placement/pages/PlacementPage.tsx",
  "features/practice/api.ts",
  "features/practice/schemas.ts",
  "features/practice/pages/PracticePage.tsx",
  "features/practice/components/AskPanel.tsx",
  "features/review/pages/ReviewPage.tsx",
  "features/settings/pages/SettingsPage.tsx",
  "features/settings/components/TotpCard.tsx",
  "features/stats/api.ts",
  "features/stats/pages/StatsPage.tsx",
  "features/today/pages/TodayPage.tsx",
  "features/uploads/api.ts",
  "features/uploads/schemas.ts",
  "features/uploads/components/ImportSection.tsx",
] as const;

/** 已经迁走的旧路径：不得重新出现，否则同一个模块会有两份来源。 */
const LEGACY_PATHS = [
  "app",
  "features/shell",
  "features/auth/session.ts",
  "features/settings/store.ts",
  "lib/utils.ts",
  "lib/format.ts",
  "lib/due-calendar.ts",
  "lib/api/account.ts",
  "lib/api/admin.ts",
  "lib/api/analytics.ts",
  "lib/api/content.ts",
  "lib/api/guest-upgrade.ts",
  "lib/api/practice.ts",
  "lib/api/totp.ts",
  "lib/api/__tests__",
  "lib/schemas/account.ts",
  "lib/schemas/admin.ts",
  "lib/schemas/analytics.ts",
  "lib/schemas/content.ts",
  "lib/schemas/practice.ts",
] as const;

/** 参与路径守卫的现行文档；变更日志是历史记录，允许保留迁移前的路径写法。 */
const DOCS = [
  "AGENTS.md",
  "README.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "comment-style.md",
  "sql-profile.md",
  ...readdirSync(join(REPO, "docs"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => `docs/${name}`),
];

/** 迁移前的 Java 业务包路径与前端模块路径：文档里的指引必须指向现行位置。 */
const STALE_DOC_PATTERNS = [
  /io\.github\.codejinxz\.yilian\.(?:admin|auth|content|practice|system|upload)\./u,
  /@\/lib\/(?:api\/(?:account|admin|analytics|content|guest-upgrade|practice|totp)|schemas\/(?:account|admin|analytics|content|practice)|utils|format|due-calendar)(?![\w/-])/u,
  /lib\/(?:api|schemas)\/(?:account|admin|analytics|content|guest-upgrade|practice|totp)\.tsx?\b/u,
  /lib\/(?:utils|format|due-calendar)\.tsx?\b/u,
  /features\/shell\//u,
  /features\/(?:auth\/session|settings\/store)\.tsx?\b/u,
  /web\/src\/app\/(?:router|providers)/u,
];

const SPECIFIER = /["']((?:@\/|\.{1,2}\/)[^"'\n]+)["']/gu;

/** 递归收集 src 下的 ts/tsx 源文件。 */
function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      sourceFiles(path, acc);
    } else if (/\.(ts|tsx)$/u.test(name)) {
      acc.push(path);
    }
  }
  return acc;
}

/** 判断一条模块说明符能否落到真实文件：别名按 src 根解析，相对路径按引用文件所在目录解析。 */
function resolves(spec: string, fromFile: string): boolean {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : resolve(dirname(fromFile), spec);
  if (/\.(json|css|svg|png)$/u.test(base)) {
    return existsSync(base);
  }
  return [".ts", ".tsx", "/index.ts", "/index.tsx"].some((suffix) => existsSync(base + suffix));
}

describe("源码结构守卫", () => {
  it("[AC-2] 目标树锚点存在且旧路径已清", () => {
    expect(ANCHORS.length).toBeGreaterThan(0);
    const missing = ANCHORS.filter((path) => !existsSync(join(SRC, path)));
    const revived = LEGACY_PATHS.filter((path) => existsSync(join(SRC, path)));
    expect(missing).toEqual([]);
    expect(revived).toEqual([]);
  });

  it("[AC-2] 全部模块说明符可解析", () => {
    const unresolved: string[] = [];
    let checked = 0;
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(SPECIFIER)) {
        checked += 1;
        if (!resolves(match[1], file)) {
          unresolved.push(`${relative(SRC, file).replace(/\\/gu, "/")} -> ${match[1]}`);
        }
      }
    }
    // 哨兵：扫描必须真的覆盖到导入面，否则「零未解析」与「没扫到」无法区分。
    expect(checked).toBeGreaterThan(100);
    expect(unresolved).toEqual([]);
  });

  it("[AC-3] 路径文档已同步且无旧路径", () => {
    expect(readFileSync(join(REPO, "docs/NAMING.md"), "utf8")).toContain("modules/");
    const style = readFileSync(join(REPO, "comment-style.md"), "utf8");
    expect(style).toContain("modules/practice/dao/LlmUsageDao.java");
    expect(style).toContain("web/src/features/admin/api.ts");
    expect(readFileSync(join(REPO, "docs/API.md"), "utf8")).toContain("features/admin/schemas.ts");

    const stale = DOCS.flatMap((doc) => {
      const text = readFileSync(join(REPO, doc), "utf8");
      return STALE_DOC_PATTERNS.map((pattern) => [doc, text.match(pattern)?.[0] ?? ""] as const)
        .filter(([, matched]) => matched !== "")
        .map(([doc, matched]) => `${doc}: ${matched}`);
    });
    expect(stale).toEqual([]);
  });
});
