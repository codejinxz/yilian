import { defaultThemeSettings } from '@shell/theme/config';
import { defineThemeOverrides } from '@shell/theme/setup';

/**
 * 「稿纸与朱笔」色板，与学员端 `web/src/styles.css` 的 `:root` 变量同值：
 * 暖白纸底、墨色正文、单一朱红强调，夜读模式沿用学员端的深纸色。
 */
export const paperPalette = {
  vermilion: '#b23a2e',
  paper: '#f6f2e9',
  surface: '#fffdf8',
  ink: '#1c1b18'
} as const;

/** 正文衬线字体栈，与学员端的 `--font-serif` 同值；中文回退到宋体系，西文回退到 Georgia 系。 */
export const SERIF_FONT_STACK =
  '"Newsreader", "Iowan Old Style", "Source Serif 4", Georgia, "Songti SC", "Noto Serif CJK SC", "Noto Serif SC", serif';

/** 等宽字体栈：ID、IP、时间戳等需要逐字符对齐的内容使用。 */
export const MONO_FONT_STACK =
  '"JetBrains Mono", ui-monospace, SFMono-Regular", Consolas, "Noto Sans Mono CJK SC", monospace';

/** 墨色、纸色的 `rgb()` 形态：主题令牌里用这种写法，便于框架按 alpha 派生透明层。 */
const lightTokens = {
  boxShadow: defaultThemeSettings.tokens.light.boxShadow,
  colors: {
    container: 'rgb(255, 253, 248)',
    layout: 'rgb(246, 242, 233)',
    inverted: 'rgb(28, 27, 24)',
    'base-text': 'rgb(28, 27, 24)'
  }
};

const darkTokens = {
  colors: {
    container: 'rgb(28, 27, 20)',
    layout: 'rgb(22, 21, 15)',
    'base-text': 'rgb(232, 226, 213)'
  }
};

/**
 * 生产环境首次加载新版本时写入的主题配置：覆盖用户浏览器里缓存的主题设置，
 * 与开发环境直接使用的 `defaultThemeSettings` 取值保持一致。
 */
export const themeOverrides = defineThemeOverrides({
  themeColor: paperPalette.vermilion,
  otherColor: { ...defaultThemeSettings.otherColor },
  tokens: { light: lightTokens, dark: darkTokens }
});

/** 应用默认主题（开发环境的生效值），供界面文案与守卫用例读取。 */
export const defaultPaperTheme = defaultThemeSettings;
