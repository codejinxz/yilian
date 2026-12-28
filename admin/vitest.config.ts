import { URL, fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// 单元测试只需要 JSX 转换与路径别名；主题、路由、图标等应用插件在这里不参与，
// 用例通过显式 import 渲染被测组件，不依赖构建期自动导入。
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shell': fileURLToPath(new URL('./src/framework', import.meta.url))
    }
  },
  test: {
    css: false,
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    server: {
      deps: {
        // 这些包以 ESM 引用 "dayjs/plugin/*" 这类无扩展名的子路径，只有交给 Vite 解析才能加载；
        // 任一 @skyroc 包被外置都会把同族其余包也带进 Node 原生加载，所以整族内联
        inline: [/[\\/]@skyroc[\\/]/]
      }
    },
    setupFiles: ['./src/test/setup.ts']
  }
});
