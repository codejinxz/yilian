import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsPage } from "@/features/settings/pages/SettingsPage";
import { useShortcutStore } from "@/features/settings/shortcuts";
import { ApiError } from "@/lib/api-error";
import { createQueryClient } from "@/lib/query";

/**
 * 设置页「快捷键」节的录制交互：点击录制 → 按下组合键 → 绑定与提示即时更新，
 * Esc 取消、浏览器保留键警示、恢复默认。绑定落盘由 shortcuts 单测覆盖，这里锁定 UI 行为。
 */

const api = vi.hoisted(() => ({
  me: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api,
  ApiError: class ApiError extends Error {},
  getAccessToken: vi.fn(() => null),
  resetApiState: vi.fn(),
  setAccessToken: vi.fn(),
  isGuestSession: vi.fn(() => true),
  setAuthStateProbe: vi.fn(),
  setUnauthorizedHandler: vi.fn(),
}));

const accountApi = vi.hoisted(() => ({
  updateSettings: vi.fn(),
  getSettings: vi.fn(),
}));

vi.mock("@/features/auth/api", () => accountApi);

const engine = vi.hoisted(() => ({
  getTodaySnapshot: vi.fn(),
  exportLocalData: vi.fn(),
  listAttempts: vi.fn(),
  clearLocalData: vi.fn(),
  resetPlacementState: vi.fn(),
  setDailyGoal: vi.fn(),
}));

vi.mock("@/lib/local-engine", () => engine);

vi.mock("@/lib/pwa", () => ({
  checkForUpdate: vi.fn(),
}));

/** 最小 router 桩：设置页只用 Link 与 useNavigate；真实 Link 需要路由上下文。 */
vi.mock("@tanstack/react-router", () => ({
  Link: (props: { to?: string; search?: unknown; className?: string; children?: ReactNode }) => (
    <a href="#stub" className={props.className}>
      {props.children}
    </a>
  ),
  useNavigate: () => async () => {},
}));

/** 在 window 上派发一次键盘事件（录制监听挂在捕获阶段）。 */
function pressRawKey(
  key: string,
  modifiers: { ctrl?: boolean; meta?: boolean; alt?: boolean; shift?: boolean } = {},
): void {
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

function renderPage() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <SettingsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  useShortcutStore.setState({ overrides: {}, recordingActionId: null });
  // 游客语义：me 401（快捷键节对游客与登录用户同样渲染）。
  api.me.mockReset();
  api.me.mockRejectedValue(new ApiError(401, 40100, "请先登录"));
  engine.getTodaySnapshot.mockReset();
  engine.getTodaySnapshot.mockResolvedValue({
    date: "2026-01-05",
    timezone: "Asia/Shanghai",
    dueCount: 0,
    doneCount: 0,
    goal: 3,
    correctRate: 0,
    streakDays: 0,
  });
  engine.exportLocalData.mockReset();
  engine.listAttempts.mockReset();
  engine.listAttempts.mockResolvedValue([]);
  engine.clearLocalData.mockReset();
  engine.resetPlacementState.mockReset();
  engine.setDailyGoal.mockReset();
  accountApi.updateSettings.mockReset();
  accountApi.getSettings.mockReset();
});

describe("设置页快捷键录制（命令面板）", () => {
  it("[AC-3] 点击更改进入录制，按下 Ctrl+J 后绑定即时更新并落盘", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByTestId("shortcut-value-palette")).toHaveTextContent("Ctrl+K");

    await user.click(screen.getByTestId("shortcut-record-palette"));
    expect(screen.getByTestId("shortcut-record-hint-palette")).toHaveTextContent(
      "按下带修饰键的组合键",
    );

    pressRawKey("j", { ctrl: true });

    await waitFor(() =>
      expect(screen.getByTestId("shortcut-value-palette")).toHaveTextContent("Ctrl+J"),
    );
    expect(screen.queryByTestId("shortcut-record-hint-palette")).not.toBeInTheDocument();
    expect(screen.getByTestId("shortcut-notice-palette")).toHaveTextContent("快捷键已改为 Ctrl+J");
    expect(JSON.parse(window.localStorage.getItem("yilian.shortcuts") ?? "{}").state).toMatchObject(
      {
        overrides: { palette: "mod+j" },
      },
    );
    // 有覆盖后出现「恢复默认」入口。
    expect(screen.getByTestId("shortcut-reset-palette")).toBeInTheDocument();
  });

  it("[AC-3] Esc 取消录制：不写绑定、不出提示", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("shortcut-value-palette");

    await user.click(screen.getByTestId("shortcut-record-palette"));
    pressRawKey("Escape");

    await waitFor(() =>
      expect(screen.queryByTestId("shortcut-record-hint-palette")).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId("shortcut-value-palette")).toHaveTextContent("Ctrl+K");
    expect(useShortcutStore.getState().overrides).toEqual({});
  });

  it("[AC-3] 仅修饰键的按键不结束录制：等组合完成后才写入", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("shortcut-value-palette");

    await user.click(screen.getByTestId("shortcut-record-palette"));
    pressRawKey("Control", { ctrl: true });
    expect(screen.getByTestId("shortcut-record-hint-palette")).toBeInTheDocument();

    pressRawKey("k", { ctrl: true });
    await waitFor(() =>
      expect(screen.getByTestId("shortcut-value-palette")).toHaveTextContent("Ctrl+K"),
    );
    expect(useShortcutStore.getState().overrides).toEqual({ palette: "mod+k" });
  });

  it("[AC-3] 裸键（无修饰键）被拒收：明确提示需修饰键、绑定不变且不结束录制", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("shortcut-value-palette");

    await user.click(screen.getByTestId("shortcut-record-palette"));
    pressRawKey("j");

    const notice = screen.getByTestId("shortcut-notice-palette");
    expect(notice).toHaveTextContent("需包含 Ctrl/Alt/Shift 修饰键");
    expect(notice).toHaveAttribute("role", "alert");
    // 录制继续、绑定不变：随后按带修饰键的组合仍可成功写入。
    expect(screen.getByTestId("shortcut-record-hint-palette")).toBeInTheDocument();
    pressRawKey("j", { ctrl: true });
    await waitFor(() =>
      expect(screen.getByTestId("shortcut-value-palette")).toHaveTextContent("Ctrl+J"),
    );
    expect(useShortcutStore.getState().overrides).toEqual({ palette: "mod+j" });
  });

  it("[AC-3] 浏览器保留键（mod+l）：照改但给保留键警示", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId("shortcut-value-palette");

    await user.click(screen.getByTestId("shortcut-record-palette"));
    pressRawKey("l", { ctrl: true });

    await waitFor(() =>
      expect(screen.getByTestId("shortcut-value-palette")).toHaveTextContent("Ctrl+L"),
    );
    const notice = screen.getByTestId("shortcut-notice-palette");
    expect(notice).toHaveTextContent("浏览器地址栏");
    expect(notice).toHaveAttribute("role", "status");
    expect(useShortcutStore.getState().overrides).toEqual({ palette: "mod+l" });
  });

  it("[AC-3] 恢复默认：清除覆盖并回到注册表默认键位", async () => {
    const user = userEvent.setup();
    useShortcutStore.getState().setBinding("palette", "mod+j");
    renderPage();

    expect(await screen.findByTestId("shortcut-value-palette")).toHaveTextContent("Ctrl+J");
    await user.click(screen.getByTestId("shortcut-reset-palette"));

    await waitFor(() =>
      expect(screen.getByTestId("shortcut-value-palette")).toHaveTextContent("Ctrl+K"),
    );
    expect(screen.queryByTestId("shortcut-reset-palette")).not.toBeInTheDocument();
    expect(useShortcutStore.getState().overrides).toEqual({});
  });

  it("[AC-3] 页面固定快捷键表保留（不可绑定项），说明文案披露仅本机保存", async () => {
    renderPage();

    expect(await screen.findByText("提交 / 下一句")).toBeInTheDocument();
    expect(screen.getByText(/保存在本机浏览器，不随账号同步/)).toBeInTheDocument();
  });
});
