import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { defaultThemeSettings } from '@shell/theme/config';

import { MONO_FONT_STACK, SERIF_FONT_STACK, paperPalette, themeOverrides } from '@/theme';

// vitest 下 import.meta.url 不是 file: 形态，按本文件在磁盘上的位置定位
const viteConfig = readFileSync(resolve(__dirname, '../../vite.config.ts'), 'utf8');
const antdProvider = readFileSync(resolve(__dirname, '../features/antd/AntdProvider.tsx'), 'utf8');

describe('稿纸与朱笔主题', () => {
  it('[AC-4] 默认主色是朱红，布局底色是纸色，容器是暖白，正文是墨色', () => {
    expect(paperPalette).toEqual({ ink: '#1c1b18', paper: '#f6f2e9', surface: '#fffdf8', vermilion: '#b23a2e' });
    expect(defaultThemeSettings.themeColor).toBe(paperPalette.vermilion);
    expect(defaultThemeSettings.tokens.light.colors.layout).toBe('rgb(246, 242, 233)');
    expect(defaultThemeSettings.tokens.light.colors.container).toBe('rgb(255, 253, 248)');
    expect(defaultThemeSettings.tokens.light.colors['base-text']).toBe('rgb(28, 27, 24)');
  });

  it('[AC-4] 生产环境覆盖项与开发环境默认值一致，且不再出现模板主色', () => {
    expect(themeOverrides.themeColor).toBe(defaultThemeSettings.themeColor);
    expect(themeOverrides.tokens?.light?.colors).toEqual(defaultThemeSettings.tokens.light.colors);
    const serialized = JSON.stringify([defaultThemeSettings, themeOverrides]).toLowerCase();
    expect(serialized).not.toContain('6366f1');
  });

  it('[AC-4] 正文使用衬线字体栈，等宽内容使用等宽栈，并注入 Ant Design 令牌', () => {
    expect(SERIF_FONT_STACK).toContain('Newsreader');
    expect(SERIF_FONT_STACK.trim().endsWith('serif')).toBe(true);
    expect(MONO_FONT_STACK).toContain('JetBrains Mono');
    expect(MONO_FONT_STACK.trim().endsWith('monospace')).toBe(true);
    expect(MONO_FONT_STACK).toContain('ui-monospace, SFMono-Regular, Consolas');
    // 字体栈里带空格的字体名必须成对加引号，引号数应为偶数
    for (const stack of [SERIF_FONT_STACK, MONO_FONT_STACK]) {
      expect((stack.match(/"/g) ?? []).length % 2).toBe(0);
    }
    expect(antdProvider).toContain('fontFamily: SERIF_FONT_STACK');
    expect(antdProvider).toContain('fontFamilyCode: MONO_FONT_STACK');
  });

  it('[AC-4] 开发代理保持同源 /api 路径，不走会改写路径的前缀代理', () => {
    expect(viteConfig).toContain("'/api': { target:");
    expect(viteConfig).toContain('proxy: false');
    expect(viteConfig).not.toContain("'/proxy-");
  });
});
