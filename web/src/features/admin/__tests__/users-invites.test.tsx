import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UsersPage } from "@/features/admin/pages/UsersPage";
import { resetApiState } from "@/lib/api";
import { createQueryClient } from "@/lib/query";

/**
 * 用户页邀请码区（D9）：列表显示完整码（会话内生成过才可得）+ 点击复制 + 已用/未用状态；
 * 前缀码如实回「仅生成时展示」，不伪造可复制的假明文（服务端只存哈希）。
 */

function userRow(): Record<string, unknown> {
  return {
    id: "3",
    username: "learner",
    email: "learner@example.com",
    role: "USER",
    enabled: true,
    totpEnabled: false,
    deleted: false,
    createdAt: "2026-01-15T08:00:00Z",
    lastLoginAt: "2026-11-10T12:30:00Z",
    disabledReason: null,
    attemptsCount: 5,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function ok(data: unknown): { code: number; message: string; data: unknown } {
  return { code: 0, message: "success", data };
}

function page(items: Array<Record<string, unknown>>): unknown {
  return ok({
    items,
    page: 1,
    size: 10,
    total: items.length,
    totalPages: 1,
    hasNext: false,
  });
}

/** 用户页 fetch 桩：用户列表、邀请码列表与生成端点；会话端点按未登录打回。 */
function stubUsersApi(invites: Array<Record<string, unknown>>) {
  // 生成端点把新前缀入列：与真实后端一致——生成后再 GET 能看到新邀请码的展示前缀。
  const invitesState = [...invites];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const pathname = url.pathname;
    const method = init?.method ?? "GET";
    if (pathname === "/api/auth/refresh" || pathname === "/api/auth/me") {
      return jsonResponse({ code: 40100, message: "请先登录", data: null }, 401);
    }
    if (pathname === "/api/admin/users" && method === "GET") {
      return jsonResponse(page([userRow()]));
    }
    if (pathname === "/api/admin/invites" && method === "GET") {
      return jsonResponse(ok({ items: invitesState }));
    }
    if (pathname === "/api/admin/invites" && method === "POST") {
      invitesState.unshift({
        codePrefix: "YL-QBZN",
        used: false,
        usedBy: null,
        createdAt: "2026-11-21T04:00:00Z",
      });
      return jsonResponse(
        ok({ code: "YL-QBZN-QAZ9", codePrefix: "YL-QBZN", createdAt: "2026-11-21T04:00:00Z" }),
      );
    }
    if (pathname === "/api/admin/audit-logs") {
      return jsonResponse(page([]));
    }
    return jsonResponse({ code: 40400, message: "请求的资源不存在", data: null }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
}

function renderPage() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <UsersPage />
    </QueryClientProvider>,
  );
}

/** 读回 user-event 剪贴板桩的内容（其 readText 不在 TS DOM 类型里，收窄读取）。 */
function readClipboardText(): Promise<string> {
  const clipboard = window.navigator.clipboard as unknown as { readText(): Promise<string> };
  return clipboard.readText();
}

describe("UsersPage 邀请码列表", () => {
  beforeEach(() => {
    resetApiState();
    vi.unstubAllGlobals();
    // biome-ignore lint/suspicious/noDocumentCookie: 测试需要写入可读的 CSRF cookie
    document.cookie = "XSRF-TOKEN=test-token; path=/";
  });

  /** [AC-2] 前缀码不伪造复制：点击如实提示「仅生成时展示」，不写剪贴板。 */
  it("prefixOnlyChipExplainsInsteadOfFakeCopy_ac2", async () => {
    stubUsersApi([
      { codePrefix: "YL-OLD", used: true, usedBy: "learner", createdAt: "2026-01-01T08:00:00Z" },
    ]);
    renderPage();
    const user = userEvent.setup();

    // 已用/未用状态显式可读；截断前缀仍在（服务端契约只回前缀）。
    await screen.findByText("YL-OLD");
    expect(screen.getByText("已用")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /YL-OLD/ }));
    expect(await screen.findByText(/完整码仅在生成时展示一次/)).toBeTruthy();
    // user-event 给 window.navigator 挂的剪贴板桩仍为空：没有伪造复制。
    await expect(readClipboardText()).resolves.toBe("");
  });

  /** [AC-2] 生成后的码以完整形态入列，点击复制明文并给出反馈。 */
  it("rendersFullCodeAndCopiesOnFreshInvite_ac2", async () => {
    stubUsersApi([
      { codePrefix: "YL-OLD", used: true, usedBy: "learner", createdAt: "2026-01-01T08:00:00Z" },
    ]);
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "生成" }));

    // 列表出现完整码（不再 8 位截断），状态为「未用」。
    await screen.findByText("YL-QBZN-QAZ9");
    expect(screen.getByText("未用")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /YL-QBZN-QAZ9/ }));
    expect(await screen.findByText("已复制邀请码 YL-QBZN-QAZ9")).toBeTruthy();
    // user-event 桩上的 readText 读回写入内容：复制的是完整明文而非 8 位前缀。
    await expect(readClipboardText()).resolves.toBe("YL-QBZN-QAZ9");
  });
});

/** 抽屉练习记录条目：对齐 userAttemptSummarySchema 的 item 形状。 */
function attemptItem(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    attemptId: "501",
    sentenceId: "101",
    zh: "尽管下雨，他还是准时到了。",
    ref: "Despite the rain, he arrived on time.",
    mode: "CLOZE",
    kind: "FIRST",
    score: 80,
    createdAt: "2026-11-20T02:00:00Z",
    ...overrides,
  };
}
/** 用户抽屉 raw 链路 fetch 桩：练习记录返回 items，raw 端点按 rawResponder 应答并记录调用。 */
function stubDrawerApi(
  items: Array<Record<string, unknown>>,
  rawResponder: () => Response,
): { rawCalls: Array<{ url: string; body: Record<string, unknown> }> } {
  const rawCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const pathname = url.pathname;
    const method = init?.method ?? "GET";
    if (pathname === "/api/auth/refresh" || pathname === "/api/auth/me") {
      return jsonResponse({ code: 40100, message: "请先登录", data: null }, 401);
    }
    if (pathname === "/api/admin/users" && method === "GET") {
      return jsonResponse(page([userRow()]));
    }
    if (pathname === "/api/admin/invites") {
      return jsonResponse(ok({ items: [] }));
    }
    if (pathname === "/api/admin/audit-logs") {
      return jsonResponse(page([]));
    }
    if (pathname === "/api/admin/users/3/attempts" && method === "GET") {
      return jsonResponse(
        ok({
          metrics: { totalAttempts: items.length, avgScore: 75, activeDays30: 1, streakDays: 1 },
          heat: [0, 2],
          items,
        }),
      );
    }
    const rawMatch = pathname.match(/^\/api\/admin\/attempts\/([^/]+)\/raw$/);
    if (rawMatch && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      rawCalls.push({ url: pathname, body });
      return rawResponder();
    }
    return jsonResponse({ code: 40400, message: "请求的资源不存在", data: null }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { rawCalls };
}

/** 从多个 dialog 里定位「查看作答」原因弹窗（抽屉与弹窗同为 dialog 角色）。 */
function findReasonDialog(): HTMLElement {
  const dialog = screen
    .getAllByRole("dialog")
    .find((node) =>
      within(node).queryByText("答题原文默认不可见。查看会写入审计日志，请选择原因。"),
    );
  if (!dialog) {
    throw new Error("查看作答原因弹窗未渲染");
  }
  return dialog;
}

describe("UsersPage 用户抽屉作答原文链路", () => {
  beforeEach(() => {
    resetApiState();
    vi.unstubAllGlobals();
    // biome-ignore lint/suspicious/noDocumentCookie: 测试需要写入可读的 CSRF cookie
    document.cookie = "XSRF-TOKEN=test-token; path=/";
  });

  /** [AC-1] 抽屉→查看作答→原因→POST raw→原文渲染：红线链路逐环断言。 */
  it("drawerRawAttemptThroughReasonDialog_ac1", async () => {
    const { rawCalls } = stubDrawerApi(
      [
        attemptItem(),
        attemptItem({
          attemptId: "502",
          zh: "这部电影比我想象的更有深度。",
          ref: "This film is deeper than I expected.",
          score: null,
          kind: "REVEAL",
        }),
      ],
      () =>
        jsonResponse(
          ok({
            attemptId: "501",
            userId: "3",
            sentenceId: "101",
            answer: { text: "Although it was raining, he arrived on time." },
            grading: { id: "9001", score: 80, result: {} },
            auditId: "77",
          }),
        ),
    );
    const view = renderPage();
    const user = userEvent.setup();

    await screen.findByText("learner");
    await user.click(screen.getByText("learner"));

    const drawer = screen.getByRole("dialog");
    // 条目与「查看作答」入口逐条渲染（items ≥ 2）。
    expect(within(drawer).getAllByText("查看作答")).toHaveLength(2);
    expect(within(drawer).getByText("尽管下雨，他还是准时到了。")).toBeInTheDocument();

    const entry = within(drawer).getAllByRole("button", { name: "查看作答" })[0];
    if (!entry) {
      throw new Error("查看作答入口未渲染");
    }
    await user.click(entry);

    const reasonDialog = findReasonDialog();
    expect(within(reasonDialog).getByRole("radio", { name: "评分申诉" })).toBeInTheDocument();
    await user.click(within(reasonDialog).getByRole("radio", { name: "内容纠错" }));
    await user.click(within(reasonDialog).getByRole("button", { name: "确认" }));

    // POST raw 端点与载荷被断言：attemptId 在路径、reason 在请求体。
    expect(rawCalls).toHaveLength(1);
    expect(rawCalls[0]?.url).toBe("/api/admin/attempts/501/raw");
    expect(rawCalls[0]?.body.reason).toBe("内容纠错");

    // 原文渲染：作答原文弹窗含用户译文与参考译文。
    expect(await screen.findByText("作答原文 · 已记入审计")).toBeInTheDocument();
    expect(screen.getByText("Although it was raining, he arrived on time.")).toBeInTheDocument();
    expect(screen.getByText("Despite the rain, he arrived on time.")).toBeInTheDocument();
    view.unmount();
  });

  /** [AC-1] raw 失败降级：错误提示可见、抽屉不崩、记录仍可重试。 */
  it("drawerRawAttemptFailureShowsToastAndKeepsDrawer_ac1", async () => {
    const { rawCalls } = stubDrawerApi([attemptItem()], () =>
      jsonResponse({ code: 50000, message: "原文保留期已过，无法查看", data: null }, 500),
    );
    const view = renderPage();
    const user = userEvent.setup();

    await screen.findByText("learner");
    await user.click(screen.getByText("learner"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "查看作答" }));
    await user.click(within(findReasonDialog()).getByRole("button", { name: "确认" }));

    expect(rawCalls).toHaveLength(1);
    expect(rawCalls[0]?.body.reason).toBe("评分申诉");
    expect(await screen.findByText("原文保留期已过，无法查看")).toBeInTheDocument();

    const drawerAfter = screen.getByRole("dialog");
    expect(within(drawerAfter).getByText("尽管下雨，他还是准时到了。")).toBeInTheDocument();
    expect(within(drawerAfter).getByRole("button", { name: "查看作答" })).toBeInTheDocument();
    view.unmount();
  });

  /** [AC-1] 取消原因弹窗不发起 raw 请求：原文默认不可见的反向出口。 */
  it("drawerRawAttemptCancelDoesNotPost_ac1", async () => {
    const { rawCalls } = stubDrawerApi([attemptItem()], () => {
      throw new Error("取消后不应调用 raw 端点");
    });
    const view = renderPage();
    const user = userEvent.setup();

    await screen.findByText("learner");
    await user.click(screen.getByText("learner"));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "查看作答" }));
    await user.click(within(findReasonDialog()).getByRole("button", { name: "取消" }));

    expect(rawCalls).toHaveLength(0);
    view.unmount();
  });
});
