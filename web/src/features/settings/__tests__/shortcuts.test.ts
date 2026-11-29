import { beforeEach, describe, expect, it } from "vitest";
import {
  browserReservedReason,
  comboMatchesEvent,
  effectiveCombo,
  findRegistryConflict,
  formatCombo,
  isApplePlatform,
  normalizeEventCombo,
  parseCombo,
  useShortcutStore,
} from "@/features/settings/shortcuts";

/** 键盘事件桩：只带监听用得到的字段。 */
function keyEvent(
  key: string,
  modifiers: Partial<{ ctrl: boolean; meta: boolean; alt: boolean; shift: boolean }> = {},
): { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean } {
  return {
    key,
    ctrlKey: modifiers.ctrl ?? false,
    metaKey: modifiers.meta ?? false,
    altKey: modifiers.alt ?? false,
    shiftKey: modifiers.shift ?? false,
  };
}

describe("组合键解析与规范化", () => {
  it("parseCombo 接受规范形（mod/alt/shift 按序、至少一个修饰键 + 单个小写字母或数字）", () => {
    expect(parseCombo("mod+k")).toEqual({ mod: true, alt: false, shift: false, key: "k" });
    expect(parseCombo("mod+alt+shift+5")).toEqual({
      mod: true,
      alt: true,
      shift: true,
      key: "5",
    });
    expect(parseCombo("shift+5")).toEqual({ mod: false, alt: false, shift: true, key: "5" });
  });

  it("parseCombo 拒绝裸键、乱序修饰键、重复修饰键、未登记修饰键与非法主键", () => {
    expect(parseCombo("k")).toBeNull();
    expect(parseCombo("5")).toBeNull();
    expect(parseCombo("shift+mod+k")).toBeNull();
    expect(parseCombo("mod+mod+k")).toBeNull();
    expect(parseCombo("ctrl+k")).toBeNull();
    expect(parseCombo("mod+K")).toBeNull();
    expect(parseCombo("mod+enter")).toBeNull();
    expect(parseCombo("mod+")).toBeNull();
    expect(parseCombo("")).toBeNull();
  });

  it("normalizeEventCombo 把 Ctrl/Meta 双双归入 mod 并产出规范形", () => {
    expect(normalizeEventCombo(keyEvent("k", { ctrl: true }))).toBe("mod+k");
    expect(normalizeEventCombo(keyEvent("k", { meta: true }))).toBe("mod+k");
    expect(normalizeEventCombo(keyEvent("k", { ctrl: true, alt: true, shift: true }))).toBe(
      "mod+alt+shift+k",
    );
    expect(normalizeEventCombo(keyEvent("K", { shift: true }))).toBe("shift+k");
  });

  it("normalizeEventCombo 对裸键、仅修饰键与非字母数字主键返回 null（不可录制）", () => {
    // 裸键组合会在全局监听里劫持普通字符输入（答题框敲不进字），录制层直接拒收。
    expect(normalizeEventCombo(keyEvent("5"))).toBeNull();
    expect(normalizeEventCombo(keyEvent("j"))).toBeNull();
    expect(normalizeEventCombo(keyEvent("Control", { ctrl: true }))).toBeNull();
    expect(normalizeEventCombo(keyEvent("Enter", { ctrl: true }))).toBeNull();
    expect(normalizeEventCombo(keyEvent("Escape"))).toBeNull();
    expect(normalizeEventCombo(keyEvent("é", { alt: true }))).toBeNull();
  });

  it("comboMatchesEvent 双监听：mod 对 Ctrl 与 Meta 都放行", () => {
    expect(comboMatchesEvent("mod+k", keyEvent("k", { ctrl: true }))).toBe(true);
    expect(comboMatchesEvent("mod+k", keyEvent("k", { meta: true }))).toBe(true);
    expect(comboMatchesEvent("mod+k", keyEvent("k"))).toBe(false);
  });

  it("comboMatchesEvent 未登记的修饰键必须缺席，登记的必须在场", () => {
    expect(comboMatchesEvent("mod+k", keyEvent("k", { ctrl: true, shift: true }))).toBe(false);
    expect(comboMatchesEvent("mod+alt+k", keyEvent("k", { ctrl: true, alt: true }))).toBe(true);
    expect(comboMatchesEvent("mod+alt+k", keyEvent("k", { ctrl: true }))).toBe(false);
    expect(comboMatchesEvent("mod+k", keyEvent("j", { ctrl: true }))).toBe(false);
  });

  it("comboMatchesEvent 对非法与裸键组合键返回 false", () => {
    expect(comboMatchesEvent("ctrl+k", keyEvent("k", { ctrl: true }))).toBe(false);
    expect(comboMatchesEvent("k", keyEvent("k"))).toBe(false);
  });
});

describe("快捷键展示文案随平台", () => {
  it("isApplePlatform 优先 userAgentData.platform，退化到 navigator.platform", () => {
    expect(isApplePlatform({ userAgentData: { platform: "macOS" } } as unknown as Navigator)).toBe(
      true,
    );
    expect(
      isApplePlatform({ userAgentData: { platform: "Windows" } } as unknown as Navigator),
    ).toBe(false);
    expect(isApplePlatform({ platform: "MacIntel" } as unknown as Navigator)).toBe(true);
    expect(isApplePlatform({ platform: "Win32" } as unknown as Navigator)).toBe(false);
  });

  it("formatCombo Apple 用符号串，其余平台用加号串", () => {
    expect(formatCombo("mod+k", true)).toBe("⌘K");
    expect(formatCombo("mod+k", false)).toBe("Ctrl+K");
    expect(formatCombo("mod+alt+shift+k", true)).toBe("⌘⌥⇧K");
    expect(formatCombo("mod+alt+shift+k", false)).toBe("Ctrl+Alt+Shift+K");
    expect(formatCombo("shift+5", false)).toBe("Shift+5");
  });

  it("formatCombo 对非法组合键返回空串而不是抛错", () => {
    expect(formatCombo("ctrl+k", false)).toBe("");
  });
});

describe("冲突检测与生效键位", () => {
  it("browserReservedReason 命中浏览器保留清单返回原因，其余返回 null", () => {
    expect(browserReservedReason("mod+l")).toBe("浏览器地址栏");
    expect(browserReservedReason("mod+t")).toBe("浏览器新标签页");
    expect(browserReservedReason("mod+n")).toBe("浏览器新窗口");
    expect(browserReservedReason("mod+w")).toBe("浏览器关闭标签页");
    expect(browserReservedReason("mod+d")).toBe("浏览器收藏本书签");
    expect(browserReservedReason("mod+k")).toBeNull();
    expect(browserReservedReason("l")).toBeNull();
  });

  it("findRegistryConflict 只查动作之间的互斥，动作自身不算冲突", () => {
    expect(findRegistryConflict("mod+k", "palette", {})).toBeNull();
    expect(findRegistryConflict("mod+j", "palette", { palette: "mod+k" })).toBeNull();
  });

  it("effectiveCombo 用户覆盖优先，缺省回注册表默认", () => {
    expect(effectiveCombo({}, "palette")).toBe("mod+k");
    expect(effectiveCombo({ palette: "mod+j" }, "palette")).toBe("mod+j");
  });
});

describe("快捷键本机绑定 store（localStorage 持久化）", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useShortcutStore.setState({ overrides: {}, recordingActionId: null });
  });

  it("setBinding 写入覆盖并落盘 localStorage，录制态不落盘", () => {
    useShortcutStore.getState().setBinding("palette", "mod+j");
    useShortcutStore.getState().startRecording("palette");

    const raw = window.localStorage.getItem("yilian.shortcuts");
    expect(raw).not.toBeNull();
    const persisted = JSON.parse(String(raw)) as {
      state: { overrides: Record<string, string>; recordingActionId?: unknown };
      version: number;
    };
    expect(persisted.state.overrides).toEqual({ palette: "mod+j" });
    expect(persisted.version).toBe(1);
    expect("recordingActionId" in persisted.state).toBe(false);
  });

  it("resetBinding 移除覆盖后回注册表默认", () => {
    useShortcutStore.getState().setBinding("palette", "mod+j");
    expect(useShortcutStore.getState().overrides).toEqual({ palette: "mod+j" });

    useShortcutStore.getState().resetBinding("palette");
    expect(useShortcutStore.getState().overrides).toEqual({});
    expect(effectiveCombo(useShortcutStore.getState().overrides, "palette")).toBe("mod+k");
  });

  it("rehydrate 逐条校验落盘覆盖：未知动作、非法组合键与裸键丢弃，合法条目保留", async () => {
    window.localStorage.setItem(
      "yilian.shortcuts",
      JSON.stringify({
        state: { overrides: { palette: "mod+q", bogus: "mod+z", bare: "k" } },
        version: 0,
      }),
    );

    await Promise.resolve(useShortcutStore.persist.rehydrate());

    const { overrides } = useShortcutStore.getState();
    expect(overrides).toEqual({ palette: "mod+q" });
  });

  it("rehydrate 落盘数据损坏（非对象 overrides）时回空覆盖不崩溃", async () => {
    window.localStorage.setItem(
      "yilian.shortcuts",
      JSON.stringify({ state: { overrides: "dirty" }, version: 1 }),
    );

    await Promise.resolve(useShortcutStore.persist.rehydrate());

    expect(useShortcutStore.getState().overrides).toEqual({});
  });
});
