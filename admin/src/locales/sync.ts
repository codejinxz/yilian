// oxlint-disable import/no-unassigned-import
import { locale } from 'dayjs';

import 'dayjs/locale/zh-cn';
import 'dayjs/locale/en';

const localeMap: Record<I18n.LangType, string> = {
  'zh-CN': 'zh-cn',
  'en-US': 'en'
};

/**
 * 同步 dayjs 的本地化语言，让日期格式化跟随界面语言。
 * @param lang 界面语言标识
 */
export function syncLocales(lang: I18n.LangType) {
  locale(localeMap[lang]);
}
