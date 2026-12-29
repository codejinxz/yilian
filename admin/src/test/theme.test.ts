import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { defaultThemeSettings } from '@shell/theme/config';

import { themeOverrides } from '@/theme';

// vitest 下 import.meta.url 不是 file: 形态，按本文件在磁盘上的位置定位
const viteConfig = readFileSync(resolve(__dirname, '../../vite.config.ts'), 'utf8');
const bootstrap = readFileSync(resolve(__dirname, '../bootstrap.tsx'), 'utf8');
const antdProvider = readFileSync(resolve(__dirname, '../features/antd/AntdProvider.tsx'), 'utf8');
const indexHtml = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');

describe('Skyroc Admin 官方默认主题', () => {
  it('[AC-4] 默认色板与令牌对齐官方 default preset', () => {
    expect(defaultThemeSettings.themeColor).toBe('#646cff');
    expect(defaultThemeSettings.otherColor).toEqual({
      info: '#2080f0',
      success: '#52c41a',
      warning: '#faad14',
      error: '#f5222d'
    });
    expect(defaultThemeSettings.isInfoFollowPrimary).toBe(true);
    expect(defaultThemeSettings.tokens.light.colors).toEqual({
      container: 'rgb(255, 255, 255)',
      layout: 'rgb(247, 250, 252)',
      inverted: 'rgb(0, 20, 40)',
      'base-text': 'rgb(31, 31, 31)'
    });
    expect(defaultThemeSettings.tokens.dark?.colors).toEqual({
      container: 'rgb(28, 28, 28)',
      layout: 'rgb(18, 18, 18)',
      'base-text': 'rgb(224, 224, 224)'
    });
  });

  it('[AC-4] 生产环境覆盖项与官方默认值一致，不再保留稿纸朱笔色', () => {
    expect(themeOverrides.themeColor).toBe(defaultThemeSettings.themeColor);
    expect(themeOverrides.otherColor).toEqual(defaultThemeSettings.otherColor);
    expect(themeOverrides.isInfoFollowPrimary).toBe(defaultThemeSettings.isInfoFollowPrimary);
    expect(themeOverrides.tokens?.light?.colors).toEqual(defaultThemeSettings.tokens.light.colors);
    expect(themeOverrides.tokens?.dark?.colors).toEqual(defaultThemeSettings.tokens.dark?.colors);
    const serialized = JSON.stringify([defaultThemeSettings, themeOverrides]).toLowerCase();
    expect(serialized).not.toContain('#b23a2e');
    expect(serialized).not.toContain('#f6f2e9');
  });

  it('[AC-4] 不再注入自定义衬线字体、外部字体或页面级主题样式', () => {
    expect(bootstrap).not.toContain('paper.css');
    expect(antdProvider).not.toContain('fontFamily');
    expect(indexHtml).not.toContain('fonts.googleapis.com');
    expect(indexHtml).not.toContain('Newsreader');
  });

  it('[AC-4] 开发代理保持同源 /api 路径，不走会改写路径的前缀代理', () => {
    expect(viteConfig).toContain("'/api': { target:");
    expect(viteConfig).toContain('proxy: false');
    expect(viteConfig).not.toContain("'/proxy-");
  });
});
