import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UsersPage } from "@/features/admin/pages/UsersPage";
import { resetApiState } from "@/lib/api";
import { createQueryClient } from "@/lib/query";

/**
 * 管理端用户页「导出数据」接线：必填原因弹窗 → GET /api/admin/users/{id}/export 下载整包 JSON；
 * 演示 toast 与 audit-events 演示通道不再触发（审计由真端点服务端落库）。
 */

/** 服务端 AdminUserView 形状（API §8.1）。 */
function userRow(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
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
    ...overrides,
  };
}

/** 服务端导出 JSON 形状（API §8.20，与本人导出同构；切片行按宽松 record）。 */
function exportPayload(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    exportedAtUtc: "2026-11-21T00:00:00Z",
    account: {
      id: "3",
      username: "learner",
      email: "learner@example.com",
      createdAtUtc: "2026-01-15T08:00:00Z",
      settings: {
        timezone: "Asia/Shanghai",
        dailyGoal: 3,
        ratingStandard: "TEM8",
        desiredRetention: 0.9,
        theme: "paper",
        notificationsEnabled: false,
      },
    },
    attempts: [{ id: "a-1", userId: "3", sentenceId: "01JAAA" }],
    attemptGradings: [{ id: 11, attemptId: "a-1", score: 85 }],
    appeals: [],
    reviewCards: [],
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

/** 用户页 fetch 桩：列表、抽屉练习记录、me/refresh 与导出端点观测。 */
function stubUsersApi(options: {
  users: Array<Record<string, unknown>>;
  exportStatus?: number;
  exportBody?: unknown;
}) {
  const exportCalls: Array<{ userId: string; reason: string | null }> = [];
  const auditEventCalls: number[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const pathname = url.pathname;
    const method = init?.method ?? "GET";
    if (pathname === "/api/auth/refresh" || pathname === "/api/auth/me") {
      return jsonResponse({ code: 40100, message: "请先登录", data: null }, 401);
    }
    if (pathname === "/api/admin/users" && method === "GET") {
      if (url.searchParams.get("role") === "ADMIN") {
        return jsonResponse(page([{ ...userRow({ id: "1", username: "admin", role: "ADMIN" }) }]));
      }
      return jsonResponse(page(options.users));
    }
    if (pathname === "/api/admin/invites") {
      return jsonResponse(ok({ items: [] }));
    }
    if (pathname === "/api/admin/audit-logs") {
      return jsonResponse(page([]));
    }
    const attempts = pathname.match(/^\/api\/admin\/users\/([^/]+)\/attempts$/);
    if (attempts && method === "GET") {
      return jsonResponse(
        ok({
          metrics: { totalAttempts: 5, avgScore: 80, activeDays30: 2, streakDays: 1 },
          heat: [],
          items: [],
        }),
      );
    }
    const exportMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/export$/);
    if (exportMatch && method === "GET") {
      exportCalls.push({ userId: exportMatch[1] ?? "", reason: url.searchParams.get("reason") });
      if (options.exportStatus !== undefined) {
        return jsonResponse(options.exportBody, options.exportStatus);
      }
      return jsonResponse(exportPayload());
    }
    if (pathname === "/api/admin/audit-events" && method === "POST") {
      auditEventCalls.push(1);
      return jsonResponse(ok({ id: "1" }));
    }
    return jsonResponse({ code: 40400, message: "请求的资源不存在", data: null }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { exportCalls, auditEventCalls };
}

/** jsdom 缺 ObjectURL 实现；仅补静态方法，保留 URL 构造器供 fetch 桩解析。 */
function stubObjectUrl() {
  const createObjectUrl = vi.fn(() => "blob:mock-url");
  const revokeObjectUrl = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    value: createObjectUrl,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revokeObjectUrl,
    configurable: true,
    writable: true,
  });
  const clicks: Array<HTMLAnchorElement> = [];
  const originalCreateElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag, options) => {
    if (tag === "a") {
      const anchor = originalCreateElement("a", options);
      anchor.click = () => clicks.push(anchor);
      return anchor;
    }
    return originalCreateElement(tag, options);
  });
  return { createObjectUrl, revokeObjectUrl, clicks };
}

function renderPage() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <UsersPage />
    </QueryClientProvider>,
  );
}

describe("UsersPage 导出数据接真实接口", () => {
  beforeEach(() => {
    resetApiState();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // biome-ignore lint/suspicious/noDocumentCookie: 测试需要写入可读的 CSRF cookie
    document.cookie = "XSRF-TOKEN=test-token; path=/";
  });

  /** 导出主链路：必填原因弹窗 → GET export 携带 reason → 附件落盘（文件名含用户标识）。 */
  it("exportThroughReasonDialogDownloadsPackage", async () => {
    const { exportCalls, auditEventCalls } = stubUsersApi({ users: [userRow()] });
    const { createObjectUrl, revokeObjectUrl, clicks } = stubObjectUrl();
    const view = renderPage();
    const user = userEvent.setup();

    await screen.findByText("learner");
    await user.click(screen.getByText("learner"));

    const drawer = screen.getByRole("dialog");
    await user.click(within(drawer).getByRole("button", { name: "导出数据" }));

    const dialogs = screen.getAllByRole("dialog");
    const reasonDialog = dialogs.find((node) => within(node).queryByText(/导出该用户的账号/));
    if (!reasonDialog) {
      throw new Error("导出数据原因弹窗未渲染");
    }
    await user.click(within(reasonDialog).getByRole("button", { name: "确认" }));

    expect(exportCalls).toHaveLength(1);
    expect(exportCalls[0]?.userId).toBe("3");
    expect(exportCalls[0]?.reason).toBe("用户申请");
    // 演示通道已迁真端点：审计由服务端落库，前端不再调 audit-events。
    expect(auditEventCalls).toHaveLength(0);
    await waitFor(() => expect(screen.getByText(/已下载 3 的数据导出包/)).toBeInTheDocument());
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(clicks).toHaveLength(1);
    expect(clicks[0]?.download).toMatch(/^yilian-export-user-3-\d{4}-\d{2}-\d{2}\.json$/);
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:mock-url");
    view.unmount();
  });

  /** 失败路径：40400 信封的中文文案如实透出，不产生下载。 */
  it("exportFailureSurfacesEnvelopeMessage", async () => {
    stubUsersApi({
      users: [userRow()],
      exportStatus: 404,
      exportBody: { code: 40400, message: "用户不存在", data: null },
    });
    stubObjectUrl();
    const view = renderPage();
    const user = userEvent.setup();

    await screen.findByText("learner");
    await user.click(screen.getByText("learner"));

    const drawer = screen.getByRole("dialog");
    await user.click(within(drawer).getByRole("button", { name: "导出数据" }));

    const dialogs = screen.getAllByRole("dialog");
    const reasonDialog = dialogs.find((node) => within(node).queryByText(/导出该用户的账号/));
    if (!reasonDialog) {
      throw new Error("导出数据原因弹窗未渲染");
    }
    await user.click(within(reasonDialog).getByRole("button", { name: "确认" }));

    await waitFor(() => expect(screen.getByText("用户不存在")).toBeInTheDocument());
    view.unmount();
  });
});
