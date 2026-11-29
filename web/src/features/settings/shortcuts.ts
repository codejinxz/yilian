/**
 * 快捷键注册表与本机绑定：动作 → 组合键映射、组合键规范化、冲突提示与 Zustand persist。
 *
 * 为什么独立于 settings store：快捷键是纯本机偏好且带自己的存储键与校验规则，
 * 并入 `yilian.settings` 需要抬版本迁移整份偏好；独立 persist 让迁移只影响自身。
 * 组合键以 `mod+k` 这类规范形存储：`mod` 在 Apple 平台指 Meta、其余平台指 Ctrl，
 * 匹配时两者都放行（Apple 用户按 Ctrl+K、Windows 用户按 Meta+K 同样触发）。
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";

/** 可绑定动作 id；新动作在 SHORTCUT_ACTIONS 追加即可，结构与存储都预留。 */
export type ShortcutActionId = "palette";

/** 组合键里允许的修饰键；规范形按 mod → alt → shift 排序。 */
type ShortcutModifier = "mod" | "alt" | "shift";

/** 解析后的组合键：各修饰键开关 + 主键（单个小写字母或数字）。 */
interface ParsedCombo {
  mod: boolean;
  alt: boolean;
  shift: boolean;
  /** 主键：单个小写字母或数字。 */
  key: string;
}

/** 可绑定动作的注册表条目：展示信息 + 平台缺省键位。 */
export interface ShortcutAction {
  id: ShortcutActionId;
  /** 设置页动作名。 */
  label: string;
  /** 设置页动作说明。 */
  hint: string;
  /** 平台无关的缺省组合键（规范形）。 */
  defaultCombo: string;
}

/** 动作注册表：设置页录制列表与面板监听都以此为准。 */
export const SHORTCUT_ACTIONS: readonly ShortcutAction[] = [
  {
    id: "palette",
    label: "命令面板",
    hint: "唤起面板，搜索并跳转各页面",
    defaultCombo: "mod+k",
  },
];

/** 浏览器保留组合键清单：`mod` 双义，因此同一组合在任一平台都可能被浏览器抢占；警示但允许绑定。 */
const BROWSER_RESERVED: ReadonlyArray<readonly [string, string]> = [
  ["mod+l", "浏览器地址栏"],
  ["mod+t", "浏览器新标签页"],
  ["mod+n", "浏览器新窗口"],
  ["mod+w", "浏览器关闭标签页"],
  ["mod+d", "浏览器收藏本书签"],
];

/**
 * 判断当前平台是否为 Apple 系（macOS / iOS）；优先 userAgentData，退化到 platform 串。
 * @param nav Navigator 对象，默认取全局；测试可注入桩
 * @returns Apple 系平台为 true
 */
export function isApplePlatform(nav: Navigator = navigator): boolean {
  const withUaData = nav as Navigator & { userAgentData?: { platform?: string } };
  const platform = withUaData.userAgentData?.platform ?? nav.platform ?? "";
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

/**
 * 解析规范形组合键；修饰键只认 mod/alt/shift、必须按序且不重复、至少一个，主键限单个小写字母或数字。
 * 裸键（无修饰键）一律拒收：全局触发键无修饰必然劫持普通字符输入（答题框、搜索框都敲不进字），
 * 也与练习页裸 1/2 切模式双触发；注册表因此任何时刻都不会持有裸键组合。
 * @param combo 组合键字符串，如 `mod+shift+k`
 * @returns 解析结果；非法格式返回 null
 */
export function parseCombo(combo: string): ParsedCombo | null {
  const parts = combo.split("+");
  const key = parts.pop();
  if (!key || !/^[a-z0-9]$/.test(key)) {
    return null;
  }
  const canonicalOrder: ShortcutModifier[] = ["mod", "alt", "shift"];
  const parsed: ParsedCombo = { mod: false, alt: false, shift: false, key };
  // 修饰键按 mod → alt → shift 的既定次序单调递增：乱序/重复/未登记修饰键都视为非法，
  // 保证同一组合只有一个规范形（shift+mod+k 拒收，shift+5 这类缺前缀修饰键合法）。
  let lastIndex = -1;
  for (const part of parts) {
    const index = canonicalOrder.indexOf(part as ShortcutModifier);
    if (index === -1 || index <= lastIndex) {
      return null;
    }
    parsed[part as ShortcutModifier] = true;
    lastIndex = index;
  }
  if (lastIndex === -1) {
    return null;
  }
  return parsed;
}

/**
 * 把键盘事件规范化为规范形组合键；无任何修饰键的裸键、仅按下修饰键、或主键不是字母/数字时返回 null。
 * Ctrl 与 Meta 任一按下都归入 `mod`（双义），录制的组合键因此跨平台可复现；
 * 至少一个修饰键是录制硬约束——裸键组合会在全局监听里劫持普通输入。
 * @param event 键盘事件（真实事件或测试桩，只读四个修饰键布尔与 key）
 * @returns 规范形组合键；不可录制时返回 null
 */
export function normalizeEventCombo(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): string | null {
  const key = event.key.toLowerCase();
  if (!/^[a-z0-9]$/.test(key)) {
    return null;
  }
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) {
    parts.push("mod");
  }
  if (event.altKey) {
    parts.push("alt");
  }
  if (event.shiftKey) {
    parts.push("shift");
  }
  // 裸键（无修饰键）不产出组合键：录制层拒绝，全局监听也就永远不会命中裸键。
  if (parts.length === 0) {
    return null;
  }
  parts.push(key);
  return parts.join("+");
}

/**
 * 判断键盘事件是否命中组合键；`mod` 对 Ctrl 与 Meta 都放行，其余修饰键要求严格一致。
 * @param combo 规范形组合键
 * @param event 键盘事件（真实事件或测试桩）
 * @returns 命中返回 true
 */
export function comboMatchesEvent(
  combo: string,
  event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean },
): boolean {
  const parsed = parseCombo(combo);
  if (!parsed || event.key.toLowerCase() !== parsed.key) {
    return false;
  }
  const modPressed = parsed.mod ? event.ctrlKey || event.metaKey : !event.ctrlKey && !event.metaKey;
  return modPressed && parsed.alt === event.altKey && parsed.shift === event.shiftKey;
}

/**
 * 把组合键格式化为随平台显示的快捷键文案：Apple 用符号串（⌘⇧K），其余用加号串（Ctrl+Shift+K）。
 * @param combo 规范形组合键
 * @param isMac 是否 Apple 平台
 * @returns 展示文案；组合键非法时返回空串
 */
export function formatCombo(combo: string, isMac: boolean): string {
  const parsed = parseCombo(combo);
  if (!parsed) {
    return "";
  }
  if (isMac) {
    let text = "";
    if (parsed.mod) text += "⌘";
    if (parsed.alt) text += "⌥";
    if (parsed.shift) text += "⇧";
    return text + parsed.key.toUpperCase();
  }
  const parts: string[] = [];
  if (parsed.mod) parts.push("Ctrl");
  if (parsed.alt) parts.push("Alt");
  if (parsed.shift) parts.push("Shift");
  parts.push(parsed.key.toUpperCase());
  return parts.join("+");
}

/**
 * 查组合键是否落在浏览器保留清单；命中只作警示，不阻止绑定（由用户自行权衡）。
 * @param combo 规范形组合键
 * @returns 保留原因说明；不在清单返回 null
 */
export function browserReservedReason(combo: string): string | null {
  return BROWSER_RESERVED.find(([reserved]) => reserved === combo)?.[1] ?? null;
}

/**
 * 查注册表内其他动作是否已绑定同一组合键；互斥指动作之间，动作自身不算冲突。
 * @param combo 候选规范形组合键
 * @param currentId 正在绑定的动作 id
 * @param overrides 用户已保存的绑定覆盖
 * @returns 冲突的动作；无冲突返回 null
 */
export function findRegistryConflict(
  combo: string,
  currentId: ShortcutActionId,
  overrides: Partial<Record<ShortcutActionId, string>>,
): ShortcutAction | null {
  return (
    SHORTCUT_ACTIONS.find(
      (action) => action.id !== currentId && effectiveCombo(overrides, action.id) === combo,
    ) ?? null
  );
}

/**
 * 动作当前生效的组合键：用户覆盖优先，缺省回注册表默认。
 * @param overrides 用户已保存的绑定覆盖
 * @param id 动作 id
 * @returns 生效组合键（规范形）
 */
export function effectiveCombo(
  overrides: Partial<Record<ShortcutActionId, string>>,
  id: ShortcutActionId,
): string {
  return overrides[id] ?? SHORTCUT_ACTIONS.find((action) => action.id === id)?.defaultCombo ?? "";
}

/** persist 落盘字段：只有用户显式覆盖过的绑定；录制态是瞬时的，不落盘。 */
interface PersistedShortcuts {
  overrides: Partial<Record<ShortcutActionId, string>>;
}

interface ShortcutState extends PersistedShortcuts {
  /** 录制中的动作 id；AppShell 据此暂停面板快捷键，设置页据此挂录制监听。null 表示不在录制。 */
  recordingActionId: ShortcutActionId | null;
  /** 写入某动作的绑定组合键（规范形）。 */
  setBinding: (id: ShortcutActionId, combo: string) => void;
  /** 恢复某动作为注册表默认（即移除覆盖）。 */
  resetBinding: (id: ShortcutActionId) => void;
  /** 进入录制态；同一时间只允许一个动作在录制。 */
  startRecording: (id: ShortcutActionId) => void;
  /** 退出录制态。 */
  stopRecording: () => void;
}

/**
 * 迁移旧落盘数据：逐条组合键重新解析，非法条目直接丢弃——脏数据宁可回默认，不可破坏监听。
 * @param persisted 旧落盘数据
 * @returns 迁移后的覆盖表
 */
function migratePersisted(persisted: unknown): PersistedShortcuts {
  if (typeof persisted !== "object" || persisted === null) {
    return { overrides: {} };
  }
  const raw = (persisted as { overrides?: unknown }).overrides;
  if (typeof raw !== "object" || raw === null) {
    return { overrides: {} };
  }
  const overrides: Partial<Record<ShortcutActionId, string>> = {};
  for (const [id, combo] of Object.entries(raw as Record<string, unknown>)) {
    if (
      SHORTCUT_ACTIONS.some((action) => action.id === id) &&
      typeof combo === "string" &&
      parseCombo(combo) !== null
    ) {
      overrides[id as ShortcutActionId] = combo;
    }
  }
  return { overrides };
}

/**
 * 快捷键本机绑定：localStorage 持久化（本地优先），登录态无关，不进服务端设置。
 * 面板监听与设置页录制都订阅本 store，改绑后即时生效。
 */
export const useShortcutStore = create<ShortcutState>()(
  persist(
    (set) => ({
      overrides: {},
      recordingActionId: null,
      setBinding: (id, combo) => {
        set((state) => ({ overrides: { ...state.overrides, [id]: combo } }));
      },
      resetBinding: (id) => {
        set((state) => {
          const next = { ...state.overrides };
          delete next[id];
          return { overrides: next };
        });
      },
      startRecording: (id) => {
        set({ recordingActionId: id });
      },
      stopRecording: () => {
        set({ recordingActionId: null });
      },
    }),
    {
      name: "yilian.shortcuts",
      version: 1,
      migrate: migratePersisted,
      // 同版本号的落盘数据不会走 migrate；merge 统一再过一遍校验，脏数据不进内存态。
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...migratePersisted(persistedState),
      }),
      partialize: (state): PersistedShortcuts => ({ overrides: state.overrides }),
    },
  ),
);
