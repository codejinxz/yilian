import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ADMIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(ADMIN_ROOT, 'src');

/** 不参与扫描的目录：vendored 框架、测试基础设施与用例自身。 */
function isSkippedDirectory(path: string) {
  return path === join(SRC, 'framework') || path === join(SRC, 'test') || basename(path) === '__tests__';
}

/** 递归收集 src 下的一方源码与样式文件；不含 vendored 的 src/framework，也不含测试自身（测试会列举被禁止的字面量）。 */
function firstPartySourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (!isSkippedDirectory(path)) {
        firstPartySourceFiles(path, acc);
      }
    } else if (/\.(ts|tsx|css|scss)$/u.test(entry)) {
      acc.push(path);
    }
  }
  return acc;
}

describe('管理端结构守卫', () => {
  it('[AC-1] 不依赖学员端：源码不 import web/src，package.json 不含学员端专有的 Tailwind / shadcn 依赖', () => {
    const pkg = JSON.parse(readFileSync(join(ADMIN_ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(deps).length).toBeGreaterThan(20);
    // 学员端专有的 Tailwind / shadcn 生态不得成为管理端直接依赖
    expect(Object.keys(deps).filter(name => /tailwind|shadcn|radix|class-variance-authority/iu.test(name))).toEqual([]);

    // 哨兵：扫描必须真的覆盖到一方源码，避免目录路径写错时空集通过
    const sources = firstPartySourceFiles(SRC);
    expect(sources.length).toBeGreaterThan(50);
    const offenders = sources
      .map(file => ({ file, text: readFileSync(file, 'utf8') }))
      .filter(({ text }) => /from\s+['"][^'"]*\/web\/src|import\(['"][^'"]*\/web\/src|from\s+['"]\.\.\/\.\.\/web\//u.test(text))
      .map(({ file }) => relative(ADMIN_ROOT, file));
    expect(offenders).toEqual([]);
  });

  it('[AC-1] access token 不落浏览器持久存储：源码里没有把 token / refreshToken 写入 localStorage、sessionStorage 或 storage 助手', () => {
    const sources = firstPartySourceFiles(SRC);
    expect(sources.length).toBeGreaterThan(50);
    const offenders = sources
      .map(file => ({ file, text: readFileSync(file, 'utf8') }))
      .filter(({ text }) =>
        /(localStg|localStorage|sessionStorage)\.(set|setItem)\([^)]*token/iu.test(text)
      )
      .map(({ file }) => relative(ADMIN_ROOT, file));
    expect(offenders).toEqual([]);
  });

  it('[AC-1] 模板演示遗留已清除：mock 地址与令牌、演示页、演示账号、动态路由拉取', () => {
    const files = firstPartySourceFiles(SRC).map(file => readFileSync(file, 'utf8')).join('\n');
    expect(files).not.toContain('apifox');
    expect(files).not.toContain('mock.apifox');
    expect(files).not.toContain('VITE_OTHER_SERVICE_BASE_URL');
    for (const envFile of ['.env', '.env.test', '.env.prod']) {
      expect(readFileSync(join(ADMIN_ROOT, envFile), 'utf8')).not.toContain('apifox');
    }
    for (const legacy of [
      'pages/(auth)/login/code-login.tsx',
      'pages/(auth)/login/register.tsx',
      'pages/(auth)/login/reset-pwd.tsx',
      'pages/(admin)/home',
      'service/api/route',
      'features/menus/dynamic-routes.ts',
      'utils/service.ts'
    ]) {
      expect(existsSync(join(SRC, legacy))).toBe(false);
    }
    // 模板登录页写死的演示账号与口令
    expect(files).not.toMatch(/userName:\s*['"](Soybean|Super|Admin|User)['"]/u);
    expect(files).not.toContain("'123456'");
  });

  it('[AC-1] 登录相关页面走真实后端端点：验证码、登录、两步验证、刷新、登出、当前用户', () => {
    const urls = readFileSync(join(SRC, 'service', 'api', 'auth', 'urls.ts'), 'utf8');
    for (const path of ['/auth/captcha-image', '/auth/login/totp', '/auth/login', '/auth/refresh', '/auth/logout', '/auth/me']) {
      expect(urls).toContain(path);
    }
    expect(readFileSync(join(SRC, 'service', 'api', 'audit-logs', 'urls.ts'), 'utf8')).toContain('/admin/audit-logs');
  });

  it('[AC-1] 9 个管理页面路由与静态菜单齐全，首页指向 /overview，路由树由构建生成', () => {
    const routes: Array<[string, string, number]> = [
      ['overview', '概览', 10],
      ['users', '用户', 20],
      ['banks', '题库', 30],
      ['sentences', '题目', 40],
      ['appeals', '申诉', 50],
      ['models', '模型', 60],
      ['generation', '出题', 70],
      ['errors', '异常', 80],
      ['ops', '运维', 90],
      ['audit-logs', '操作日志', 100]
    ];
    const routeTree = readFileSync(join(SRC, 'features', 'router', 'routeTree.gen.ts'), 'utf8');
    for (const [route, title, order] of routes) {
      const file = join(SRC, 'pages', '(admin)', route, 'index.tsx');
      expect(existsSync(file)).toBe(true);
      const content = readFileSync(file, 'utf8');
      expect(content).toContain(`createFileRoute('/(admin)/${route}/')`);
      expect(content).toContain(`title: '${title}'`);
      expect(content).toContain(`order: ${order}`);
      expect(routeTree).toContain(`/(admin)/${route}/`);
    }
    expect(readFileSync(join(ADMIN_ROOT, '.env'), 'utf8')).toContain('VITE_ROUTE_HOME=/overview');
  });
});
