import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OpsPage } from "@/features/admin/pages/OpsPage";
import { resetApiState } from "@/lib/api";
import { createQueryClient } from "@/lib/query";

/**
 * 运维页真实化接线（API §8.21–§8.23）：会话列表 + 吊销（原因弹窗 → DELETE）与限流投影
 * （正常/Redis 降级）走真实端点；页面级演示态标注移除，备份/判分版本保留内联演示标注。
 */

/** 服务端会话行（API §8.21）：sessionId 为行主键，sessionDigest 为凭据摘要。 */
function sessionRow(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    sessionId: "3f9d6a1e-8b2c-4d5e-9f01-a2b3c4d5e6f7",
    sessionDigest: "7c1d2e3f…",
    username: "learner",
    ip: null,
    createdAt: "2026-11-21T02:00:00Z",
    lastAccessedAt: "2026-11-21T08:30:00Z",
    ...overrides,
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

/** 运维页 fetch 桩：会话分页、限流投影与吊销端点观测。 */
function stubOpsApi(options: {
  sessions: Array<Record<string, unknown>>;
  rateLimits: unknown;
  revokeStatus?: number;
  revokeBody?: unknown;
}) {
  const deleteCalls: Array<{ path: string; reason: string | null }> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const pathname = url.pathname;
    const method = init?.method ?? "GET";
    if (pathname === "/api/auth/refresh" || pathname === "/api/auth/me") {
      return jsonResponse({ code: 40100, message: "请先登录", data: null }, 401);
    }
    if (pathname === "/api/admin/ops/sessions" && method === "GET") {
      return jsonResponse(page(options.sessions));
    }
    if (pathname === "/api/admin/ops/rate-limits" && method === "GET") {
      return jsonResponse(ok(options.rateLimits));
    }
    const revokeMatch = pathname.match(/^\/api\/admin\/ops\/sessions\/([^/]+)$/);
    if (revokeMatch && method === "DELETE") {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
      deleteCalls.push({ path: revokeMatch[1] ?? "", reason: body.reason ?? null });
      if (options.revokeStatus !== undefined) {
        return jsonResponse(options.revokeBody, options.revokeStatus);
      }
      return jsonResponse(ok({ revoked: true }));
    }
    return jsonResponse({ code: 40400, message: "请求的资源不存在", data: null }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { deleteCalls, fetchMock };
}

function renderPage() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <OpsPage />
    </QueryClientProvider>,
  );
}

describe("OpsPage 运维页真实化", () => {
  beforeEach(() => {
    resetApiState();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // biome-ignore lint/suspicious/noDocumentCookie: 测试需要写入可读的 CSRF cookie
    document.cookie = "XSRF-TOKEN=test-token; path=/";
  });

  /** [AC-4] 真实渲染：会话行（用户名/凭据摘要）与限流投影条目；页面级演示态标注移除。 */
  it("rendersRealSessionsAndRateLimitsWithoutDemoBanner", async () => {
    stubOpsApi({
      sessions: [sessionRow()],
      rateLimits: {
        items: [
          { dimension: "ip", scene: "login", target: "203.0.113.7", count: 5, windowSeconds: 59 },
        ],
        degraded: false,
        hint: null,
      },
    });
    const view = renderPage();
    const user = userEvent.setup();

    await screen.findByText("learner");
    expect(screen.getByText(/7c1d2e3f/)).toBeInTheDocument();
    expect(screen.getByText("IP · login")).toBeInTheDocument();
    expect(screen.getByText(/203\.0\.113\.7 · 计数 5 · 窗口约 59 秒/)).toBeInTheDocument();
    // 页面级「本页为演示态」横幅已移除；备份/判分版本两区保留内联演示标注。
    expect(screen.queryByText(/本页为演示态/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/演示示例/)).toHaveLength(2);
    // 吊销确认弹窗默认关闭。
    expect(screen.queryByRole("button", { name: "确认" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "吊销" }));
    expect(screen.getByRole("button", { name: "确认" })).toBeEnabled();
    view.unmount();
  });

  /** [AC-4] 吊销交互：原因弹窗预设原因 → DELETE /admin/ops/sessions/{id} → 列表失效刷新 + toast。 */
  it("revokesSessionThroughReasonDialogAndRefreshesList", async () => {
    const { deleteCalls, fetchMock } = stubOpsApi({
      sessions: [sessionRow()],
      rateLimits: { items: [], degraded: false, hint: null },
    });
    const view = renderPage();
    const user = userEvent.setup();

    await screen.findByText("learner");
    await user.click(screen.getByRole("button", { name: "吊销" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/旧 Cookie 立即 401/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "确认" }));

    expect(deleteCalls).toHaveLength(1);
    expect(deleteCalls[0]?.path).toBe("3f9d6a1e-8b2c-4d5e-9f01-a2b3c4d5e6f7");
    expect(deleteCalls[0]?.reason).toBe("设备丢失");
    // 吊销成功后失效会话查询：初始拉取 + 失效重拉各一次。
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([input]) => String(input).includes("/api/admin/ops/sessions"))
          .length,
      ).toBeGreaterThanOrEqual(2),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(/已吊销会话/);
    view.unmount();
  });

  /** [AC-4] Redis 降级分支：HTTP 200 + degraded=true → 空列表 + 提示字段展示，不出错误态。 */
  it("showsDegradedHintWhenRedisUnavailable", async () => {
    stubOpsApi({
      sessions: [],
      rateLimits: {
        items: [],
        degraded: true,
        hint: "Redis 不可用，限流计数暂不可见；主链路未受影响。",
      },
    });
    const view = renderPage();

    await screen.findByText(/Redis 不可用，限流计数暂不可见/);
    expect(screen.getByText("没有活跃会话。")).toBeInTheDocument();
    expect(screen.queryByText("当前窗口内没有限流计数记录。")).not.toBeInTheDocument();
    expect(screen.queryByText(/限流请求失败/)).toBeNull();
    view.unmount();
  });

  /** 失败路径：40400 信封文案如实透出，不产生假成功提示。 */
  it("surfacesRevokeFailureMessage", async () => {
    stubOpsApi({
      sessions: [sessionRow()],
      rateLimits: { items: [], degraded: false, hint: null },
      revokeStatus: 404,
      revokeBody: { code: 40400, message: "会话不存在", data: null },
    });
    const view = renderPage();
    const user = userEvent.setup();

    await screen.findByText("learner");
    await user.click(screen.getByRole("button", { name: "吊销" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "确认" }));

    await screen.findByText("会话不存在");
    view.unmount();
  });
});
