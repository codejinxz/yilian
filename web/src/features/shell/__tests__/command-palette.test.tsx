import { createMemoryHistory } from "@tanstack/react-router";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "@/app/providers";
import { createAppRouter } from "@/app/router";
import { useShortcutStore } from "@/features/settings/shortcuts";
import { resetApiState, setAccessToken } from "@/lib/api";
import {
  createMemoryEngineStorage,
  savePlacementState,
  setEngineStorageForTests,
} from "@/lib/local-engine";
import { createQueryClient } from "@/lib/query";

const ADMIN = { id: 1, username: "admin", role: "ADMIN" } as const;
const LEARNER = { id: 2, username: "demo", role: "USER" } as const;

/** 壳层 AppShell 挂载后会拉取用户设置；字段须满足 settingsSchema，避免 parseData 抛「服务响应异常」。 */
const SETTINGS = {
  timezone: "Asia/Shanghai",
  dailyGoal: 3,
  ratingStandard: "TEM8",
  desiredRetention: 0.9,
  theme: "paper",
  notificationsEnabled: false,
} as const;

/** 今日启动台查询的合法夹具；壳层始终启用该查询，字段须满足 todaySchema。 */
const TODAY = {
  date: "2026-01-05",
  timezone: "Asia/Shanghai",
  dueCount: 2,
  doneCount: 1,
  goal: 3,
  correctRate: 0,
  streakDays: 1,
} as const;

/**
 * 构造带 headers/json/text 的最小 Response。
 * @param body 响应体
 * @param status HTTP 状态
 * @returns 测试用 Response
 */
function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

/**
 * 构造后端成功信封。
 * @param data 业务数据
 * @returns code 为 0 的统一响应
 */
function successEnvelope(data: unknown): { code: number; message: string; data: unknown } {
  return { code: 0, message: "success", data };
}

/**
 * 面板测试的统一 fetch 桩：me 按用例身份应答，壳层设置与今日查询给规范应答。
 * @param principal me 端点返回的用户（管理员或普通用户）
 * @returns 已配置的 fetch mock
 */
function shellFetchMock(principal: typeof ADMIN | typeof LEARNER) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/api/auth/me")) {
      return jsonResponse(successEnvelope(principal));
    }
    if (url.endsWith("/api/me/settings")) {
      return jsonResponse(successEnvelope(SETTINGS));
    }
    if (url.endsWith("/api/practice/today")) {
      return jsonResponse(successEnvelope(TODAY));
    }
    throw new Error(`unexpected request: ${url}`);
  });
}

/**
 * 壳层路由的定级门要求本地已有「已定级」状态；预置一份让用例直达壳层页面。
 */
function markPlaced(): void {
  savePlacementState({ placed: true, startLevel: "中级·日常", missedTags: [] });
}

/**
 * 以内存 history 渲染整个应用；预置 access token 让 me() 直连桩，避开 refresh 退避拖慢断言。
 * @param initialPath 初始路由路径
 * @returns 本次渲染使用的 router
 */
function renderApp(initialPath: string) {
  setAccessToken("access-token");
  const queryClient = createQueryClient();
  const router = createAppRouter({
    queryClient,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  render(<AppProviders router={router} queryClient={queryClient} />);
  return { router };
}

/**
 * 派发全局键盘事件（面板监听挂在 window）。
 * @param key 主键
 * @param modifiers 修饰键
 */
function pressKey(
  key: string,
  modifiers: { ctrl?: boolean; meta?: boolean; alt?: boolean; shift?: boolean } = {},
): void {
  // 按键会触发面板开关等 React 状态更新，包进 act 保持测试告警干净。
  act(() => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        ctrlKey: modifiers.ctrl ?? false,
        metaKey: modifiers.meta ?? false,
        altKey: modifiers.alt ?? false,
        shiftKey: modifiers.shift ?? false,
        bubbles: true,
      }),
    );
  });
}

/** 打开命令面板并等待输入框就位、聚焦。 */
async function openPalette(): Promise<void> {
  // 等壳层挂载（页脚入口出现）再派发按键：全局监听在 useEffect 里注册，过早按键会被错过。
  await screen.findByTestId("shortcut-footer");
  pressKey("k", { ctrl: true });
  const input = await screen.findByTestId("palette-input");
  await waitFor(() => expect(document.activeElement).toBe(input));
}

beforeEach(() => {
  resetApiState();
  setEngineStorageForTests(createMemoryEngineStorage());
  window.localStorage.clear();
  useShortcutStore.setState({ overrides: {}, recordingActionId: null });
  // biome-ignore lint/suspicious/noDocumentCookie: 测试需要写入可读的 CSRF cookie
  document.cookie = "XSRF-TOKEN=test-token; path=/";
});

describe("命令面板（壳层）", () => {
  it("[AC-1] Ctrl+K 唤起：输入框自动聚焦，普通用户看到四个导航条目且无管理项", async () => {
    vi.stubGlobal("fetch", shellFetchMock(LEARNER));
    markPlaced();

    renderApp("/today");
    await openPalette();

    const dialog = screen.getByRole("dialog", { name: "命令面板" });
    expect(within(dialog).getByTestId("palette-item-today")).toBeInTheDocument();
    expect(within(dialog).getByTestId("palette-item-review")).toBeInTheDocument();
    expect(within(dialog).getByTestId("palette-item-stats")).toBeInTheDocument();
    expect(within(dialog).getByTestId("palette-item-settings")).toBeInTheDocument();
    expect(within(dialog).queryByTestId("palette-item-admin")).not.toBeInTheDocument();
  });

  it("[AC-2] Meta+K 同样唤起（mod 双监听），Windows 侧 Ctrl+K 与 Apple 侧 Cmd+K 等价", async () => {
    vi.stubGlobal("fetch", shellFetchMock(LEARNER));
    markPlaced();

    renderApp("/today");
    await screen.findByTestId("shortcut-footer");
    pressKey("k", { meta: true });

    expect(await screen.findByTestId("palette-input")).toBeInTheDocument();
  });

  it("[AC-1] 输入过滤：命中关键字的条目保留，无匹配时给空态提示", async () => {
    vi.stubGlobal("fetch", shellFetchMock(LEARNER));
    markPlaced();
    const user = userEvent.setup();

    renderApp("/today");
    await openPalette();

    await user.type(screen.getByTestId("palette-input"), "复");
    expect(screen.getByTestId("palette-item-review")).toBeInTheDocument();
    expect(screen.queryByTestId("palette-item-today")).not.toBeInTheDocument();

    await user.type(screen.getByTestId("palette-input"), "zzz");
    expect(screen.getByTestId("palette-empty")).toBeInTheDocument();
    expect(screen.queryByTestId("palette-item-review")).not.toBeInTheDocument();
  });

  it("[AC-1] ↑↓+Enter 导航：选中项跳转目标路由并关闭面板", async () => {
    vi.stubGlobal("fetch", shellFetchMock(LEARNER));
    markPlaced();
    const user = userEvent.setup();

    const { router } = renderApp("/today");
    await openPalette();

    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(router.state.location.pathname).toBe("/review"));
    expect(screen.queryByTestId("palette-input")).not.toBeInTheDocument();
  });

  it("[AC-1] Esc 关闭并还原焦点：从页脚入口打开时焦点回到页脚按钮", async () => {
    vi.stubGlobal("fetch", shellFetchMock(LEARNER));
    markPlaced();
    const user = userEvent.setup();

    renderApp("/today");
    const footer = await screen.findByTestId("shortcut-footer");
    await user.click(footer);
    await screen.findByTestId("palette-input");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("palette-input")).not.toBeInTheDocument());
    expect(document.activeElement).toBe(footer);
  });

  it("[AC-1] 点击遮罩空白关闭，点击面板内部不关闭", async () => {
    vi.stubGlobal("fetch", shellFetchMock(LEARNER));
    markPlaced();
    const user = userEvent.setup();

    renderApp("/today");
    await openPalette();

    await user.click(screen.getByTestId("palette"));
    expect(screen.getByTestId("palette-input")).toBeInTheDocument();

    await user.click(screen.getByTestId("palette-backdrop"));
    await waitFor(() => expect(screen.queryByTestId("palette-input")).not.toBeInTheDocument());
  });

  it("[AC-1] 管理员面板内可见管理条目", async () => {
    vi.stubGlobal("fetch", shellFetchMock(ADMIN));
    markPlaced();

    renderApp("/today");
    await openPalette();

    const dialog = screen.getByRole("dialog", { name: "命令面板" });
    expect(within(dialog).getByTestId("palette-item-admin")).toBeInTheDocument();
  });

  it("[AC-3] 自定义绑定即时生效：改绑 mod+j 后页脚提示更新、Ctrl+K 失效、Ctrl+J 唤起", async () => {
    vi.stubGlobal("fetch", shellFetchMock(LEARNER));
    markPlaced();
    useShortcutStore.getState().setBinding("palette", "mod+j");

    renderApp("/today");

    const footer = await screen.findByTestId("shortcut-footer");
    expect(footer).toHaveTextContent("Ctrl+J 命令面板");

    pressKey("k", { ctrl: true });
    expect(screen.queryByTestId("palette-input")).not.toBeInTheDocument();

    pressKey("j", { ctrl: true });
    expect(await screen.findByTestId("palette-input")).toBeInTheDocument();
  });

  it("[AC-3] 自定义绑定经 localStorage 恢复：刷新（重渲染）后 Ctrl+J 仍唤起", async () => {
    vi.stubGlobal("fetch", shellFetchMock(LEARNER));
    markPlaced();
    useShortcutStore.getState().setBinding("palette", "mod+j");
    expect(JSON.parse(window.localStorage.getItem("yilian.shortcuts") ?? "{}").state).toMatchObject(
      { overrides: { palette: "mod+j" } },
    );

    renderApp("/today");
    await openPaletteViaBinding();
  });

  it("[AC-1] Esc 经 window 监听也能关闭（焦点不在输入框时按 Esc）", async () => {
    vi.stubGlobal("fetch", shellFetchMock(LEARNER));
    markPlaced();

    renderApp("/today");
    await openPalette();

    pressKey("Escape");
    await waitFor(() => expect(screen.queryByTestId("palette-input")).not.toBeInTheDocument());
  });
});

/** 自定义绑定后的唤起辅助：Ctrl+J 打开并断言输入框聚焦。 */
async function openPaletteViaBinding(): Promise<void> {
  await screen.findByTestId("shortcut-footer");
  pressKey("j", { ctrl: true });
  const input = await screen.findByTestId("palette-input");
  await waitFor(() => expect(document.activeElement).toBe(input));
}
