import { i18n, setupI18n as setupCoreI18n } from '@shell/i18n';
import type { LocaleSetupOptions } from '@shell/i18n';

import { globalConfig } from '@/config';
import { localStg } from '@/utils/storage';

export { $t } from '@shell/i18n';

/**
 * 应用层的文案覆盖：把框架语言包里带模板品牌、或与译练流程不符的词条换成译练自己的说法。
 * 框架在每次切换语言时都会重新加载自己的语言包，所以这份覆盖挂在语言变化之后重放。
 */
const messageOverrides: Record<I18n.LangType, Record<string, unknown>> = {
  'en-US': {
    page: { login: { common: { loginOrRegister: 'Sign in' } } },
    system: { title: 'Yilian Admin' }
  },
  'zh-CN': {
    // 管理端没有注册入口，这个按钮只负责跳登录页
    page: { login: { common: { loginOrRegister: '登录' } } },
    system: { title: '译练管理端' }
  }
};

function applyMessageOverrides(lang: I18n.LangType) {
  i18n.addResourceBundle(lang, 'translation', messageOverrides[lang] ?? {}, true, true);
}

/**
 * 初始化 i18n：语言、回退与存储沿用全局配置，再叠加应用层文案覆盖。
 * @param options 语言初始化选项，可覆盖默认语言与语言切换回调
 */
export async function setupI18n(options: LocaleSetupOptions<I18n.LangType> = {}) {
  const { onLocaleChange, ...rest } = options;

  await setupCoreI18n({
    defaultLocale: globalConfig.defaultLang,
    fallbackLocale: 'en-US',
    localeOptions: globalConfig.defaultLangOptions,
    missingWarn: import.meta.env.DEV,
    storage: {
      getLocale: () => localStg.get('lang'),
      setLocale: lang => localStg.set('lang', lang)
    },
    ...rest,
    async onLocaleChange(lang) {
      applyMessageOverrides(lang);
      await onLocaleChange?.(lang);
    }
  });

  applyMessageOverrides(i18n.language as I18n.LangType);
}
