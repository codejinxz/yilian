import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useShortcutStore } from "@/features/settings/shortcuts";
import { useCommandShortcut } from "@/hooks/use-command-shortcut";

/**
 * jsdom 的 navigator.platform 为空串 → 平台判定稳定落在非 Apple 分支；
 * Apple 分支的文案由 shortcuts 单测经 isApplePlatform/formatCombo 直测。
 */
function keyEvent(
  key: string,
  modifiers: Partial<{ ctrl: boolean; meta: boolean; alt: boolean; shift: boolean }> = {},
): KeyboardEvent {
  return new KeyboardEvent("keydown", {
    key,
    ctrlKey: modifiers.ctrl ?? false,
    metaKey: modifiers.meta ?? false,
    altKey: modifiers.alt ?? false,
    shiftKey: modifiers.shift ?? false,
    bubbles: true,
  });
}

describe("useCommandShortcut（命令面板快捷键订阅）", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useShortcutStore.setState({ overrides: {}, recordingActionId: null });
  });

  it("缺省绑定 mod+k：文案 Ctrl+K，Ctrl+K 与 Meta+K 双双命中（双监听）", () => {
    const { result } = renderHook(() => useCommandShortcut());

    expect(result.current.combo).toBe("mod+k");
    expect(result.current.label).toBe("Ctrl+K");
    expect(result.current.matches(keyEvent("k", { ctrl: true }))).toBe(true);
    expect(result.current.matches(keyEvent("k", { meta: true }))).toBe(true);
    expect(result.current.matches(keyEvent("k"))).toBe(false);
    expect(result.current.matches(keyEvent("k", { ctrl: true, shift: true }))).toBe(false);
    expect(result.current.matches(keyEvent("j", { ctrl: true }))).toBe(false);
  });

  it("改绑 mod+j 后文案与匹配即时生效（无重挂载），旧键不再命中", () => {
    const { result } = renderHook(() => useCommandShortcut());

    act(() => {
      useShortcutStore.getState().setBinding("palette", "mod+j");
    });

    expect(result.current.combo).toBe("mod+j");
    expect(result.current.label).toBe("Ctrl+J");
    expect(result.current.matches(keyEvent("j", { ctrl: true }))).toBe(true);
    expect(result.current.matches(keyEvent("k", { ctrl: true }))).toBe(false);
  });

  it("恢复默认后回到 mod+k 文案", () => {
    const { result } = renderHook(() => useCommandShortcut());
    act(() => {
      useShortcutStore.getState().setBinding("palette", "mod+j");
    });

    act(() => {
      useShortcutStore.getState().resetBinding("palette");
    });

    expect(result.current.combo).toBe("mod+k");
    expect(result.current.label).toBe("Ctrl+K");
  });

  it("recording 随 store 录制态翻转：录制期间面板监听让位", () => {
    const { result } = renderHook(() => useCommandShortcut());
    expect(result.current.recording).toBe(false);

    act(() => {
      useShortcutStore.getState().startRecording("palette");
    });
    expect(result.current.recording).toBe(true);

    act(() => {
      useShortcutStore.getState().stopRecording();
    });
    expect(result.current.recording).toBe(false);
  });
});
