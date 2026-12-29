import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "..");
const REPO = resolve(SRC, "..", "..");

/** 当前面向开发者/使用者的现行文档（历史调研、合规终审文本与过程资料不在此守卫内）。 */
const CURRENT_DOCS = [
  "README.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "admin/README.md",
  "comment-style.md",
  "sql-profile.md",
  "docs/ACCEPTANCE.md",
  "docs/API.md",
  "docs/BACKUP-RESTORE.md",
  "docs/BOOTSTRAP.md",
  "docs/DATA-MODEL.md",
  "docs/NAMING.md",
  "docs/PRD.md",
  "tests/blackbox/README.md",
];

/** 过程性编号/里程碑/批次/评审口吻：现行文档只描述当前实现与契约。 */
const PROCESS_MARKERS: Array<[string, RegExp]> = [
  [
    "任务/批次编号",
    /\b0(?:11-[ab]|12|14|15|16|17|18|19|20|21|22|24|25|27[AB]?|28|29|30|32|33|34|35|36|49|50|53|54)\b/u,
  ],
  ["里程碑编号", /\bM[1-4](?:\.\d)?\b/u],
  [
    "过程词",
    /波次|本轮|本批|切片|评审|裁决|已收口|待收口|待实现|待验证|过渡实现|TODO\(mock\)|ErrorState variant="admin"|features\/admin/u,
  ],
  ["决策/缺口编号", /\b(?:GAP|T18|R2-01|D-\d{3})\b/u],
];

function readDoc(relativePath: string): string {
  return readFileSync(join(REPO, relativePath), "utf8");
}

describe("当前文档守卫", () => {
  it("[AC-1] 关键文档锚点描述当前三端结构与命令，不再指向已删除的旧管理端", () => {
    const readme = readDoc("README.md");
    for (const anchor of [
      "server/",
      "web/",
      "admin/",
      "@yilian/admin",
      "corepack pnpm",
      "docs/API.md",
      "docs/BOOTSTRAP.md",
      "admin/README.md",
      "/overview",
      "/audit-logs",
    ]) {
      expect(readme).toContain(anchor);
    }
    const adminReadme = readDoc("admin/README.md");
    for (const anchor of ["corepack pnpm dev", "9527", "/overview", "/audit-logs", "ROLE_ADMIN"]) {
      expect(adminReadme).toContain(anchor);
    }
    expect(readDoc("docs/NAMING.md")).toContain("admin/");
    expect(readDoc("docs/NAMING.md")).toContain("modules/");
    expect(readDoc("comment-style.md")).toContain("modules/practice/dao/LlmUsageDao.java");
    expect(readDoc("docs/API.md")).toContain("/api/");
  });

  it("[AC-1] 现行文档不含过程性编号、里程碑、历史变更记录与旧管理端路径", () => {
    const hits: string[] = [];
    for (const doc of CURRENT_DOCS) {
      const text = readDoc(doc);
      for (const [label, pattern] of PROCESS_MARKERS) {
        const matched = text.match(pattern);
        if (matched) {
          hits.push(`${doc}: ${label} -> ${matched[0]}`);
        }
      }
    }
    expect(hits).toEqual([]);
    for (const doc of CURRENT_DOCS.filter((item) => item !== "docs/API.md")) {
      expect(readDoc(doc)).not.toContain("/admin?tab=");
    }
    for (const doc of ["docs/API.md", "docs/DATA-MODEL.md", "docs/ACCEPTANCE.md"]) {
      expect(readDoc(doc)).not.toMatch(/^#{2,3} .*变更记录/mu);
    }
  });

  it("[AC-1] 当前文档中的仓库内 Markdown 链接均指向存在的文件", () => {
    const docsWithLinks = [
      ...CURRENT_DOCS,
      "docs/compliance/privacy-policy.md",
      "docs/compliance/user-agreement.md",
      "docs/compliance/age-and-minor.md",
      "docs/compliance/data-cross-border-statement.md",
    ];
    const missing: string[] = [];
    let checked = 0;
    for (const file of docsWithLinks) {
      const text = readDoc(file);
      for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/gu)) {
        let target = match[1];
        if (/^(?:https?:|mailto:|#)/u.test(target)) {
          continue;
        }
        target = target.split("#")[0] ?? "";
        if (!target) {
          continue;
        }
        checked += 1;
        const targetPath = resolve(dirname(join(REPO, file)), decodeURIComponent(target));
        if (!existsSync(targetPath)) {
          missing.push(`${file} -> ${target}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
    expect(missing).toEqual([]);
  });
});
