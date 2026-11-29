/**
 * 命令面板快捷键的组件侧入口：从快捷键注册表 store 取「命令面板」动作的当前绑定，
 * 提供随平台的展示文案与键盘事件匹配。绑定改存注册表后，本 hook 的消费方（面板监听、
 * 底部提示）经 Zustand 订阅即时生效，无需额外同步。
 */
import { useCallback } from "react";
import {
  comboMatchesEvent,
  effectiveCombo,
  formatCombo,
  isApplePlatform,
  useShortcutStore,
} from "@/features/settings/shortcuts";

/**
 * 订阅「命令面板」动作的快捷键绑定。
 * @returns combo 规范形组合键、label 随平台展示文案（⌘K / Ctrl+K）、matches 事件匹配、recording 是否处于录制态（录制时面板监听让位）
 */
export function useCommandShortcut() {
  const overrides = useShortcutStore((state) => state.overrides);
  const recordingActionId = useShortcutStore((state) => state.recordingActionId);
  // 平台判定只读环境，不会在组件生命周期内变化。
  const isMac = isApplePlatform();
  const combo = effectiveCombo(overrides, "palette");
  const label = formatCombo(combo, isMac);
  const matches = useCallback((event: KeyboardEvent) => comboMatchesEvent(combo, event), [combo]);
  return {
    combo,
    label,
    matches,
    recording: recordingActionId !== null,
  };
}
