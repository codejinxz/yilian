import { defineConfig } from '@skyroc/web-admin-vite';

// 后端在本机 8080；开发服务器与本地预览都把同源 /api 与 /actuator 原样转发（不改写路径），
// 让 HttpOnly refresh Cookie（Path=/api/auth）与 SameSite=Strict 在开发态与生产态行为一致。
const backend = 'http://localhost:8080';

const proxyRules = {
  '/actuator': { target: backend, changeOrigin: true },
  '/api': { target: backend, changeOrigin: true }
};

export default defineConfig({
  application: {
    css: {
      additionalData: '@use "@/styles/scss/global.scss" as *;'
    },
    // 模板的前缀代理会先改写路径再转发，破坏 Cookie 的路径匹配，这里关闭
    proxy: false,
    server: {
      host: '127.0.0.1',
      open: false,
      port: 9527
    }
  },
  vite: {
    // 生产构建的本地预览同样保持同源 /api，才能用真实后端验证构建产物
    preview: {
      proxy: proxyRules
    },
    server: {
      proxy: proxyRules
    }
  }
});
