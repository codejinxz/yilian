import { I18nLabel } from '@shell/ui/compose';

/**
 * 把键值记录转成选项数组：键作为 option.value，对应的文案作为 option.label。
 * @param record 键到文案的映射
 * @returns 选项数组，顺序与记录条目一致
 */
export function transformRecordToOption<T extends Record<string, string>>(record: T) {
  return Object.entries(record).map(([value, label]) => ({
    label,
    value
  })) as Common.Option<keyof T, T[keyof T]>[];
}

/**
 * 把选项文案的 i18n key 渲染成翻译后的标签。
 * @param options 带 i18n key 的选项数组
 * @returns 标签替换为翻译节点的选项数组
 */
export function translateOptions(options: Common.Option<string, I18n.I18nKey>[]) {
  return options.map(option => ({
    ...option,
    label: <I18nLabel i18nKey={option.label} />
  }));
}
