import { defaultThemeSettings } from '@shell/theme/config';
import { defineThemeOverrides } from '@shell/theme/setup';

/**
 * 生产环境首次加载新版本时写入的主题配置：与 Skyroc Admin 官方默认主题保持一致，
 * 覆盖浏览器里可能残留的旧主题缓存；开发环境直接使用 `defaultThemeSettings`。
 */
export const themeOverrides = defineThemeOverrides({
  themeColor: defaultThemeSettings.themeColor,
  otherColor: { ...defaultThemeSettings.otherColor },
  isInfoFollowPrimary: defaultThemeSettings.isInfoFollowPrimary,
  tokens: {
    light: defaultThemeSettings.tokens.light,
    dark: defaultThemeSettings.tokens.dark
  }
});
