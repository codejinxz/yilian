// oxlint-disable-next-line import/no-unassigned-import -- jest-dom 的匹配器注册靠副作用导入
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

/** jsdom 没有 ResizeObserver，而 Ant Design 的表格与选择器依赖它测量尺寸；用例只需要它存在且可调用。 */
function createResizeObserverStub() {
  return {
    disconnect() {},
    observe() {},
    unobserve() {}
  };
}

if (!('ResizeObserver' in globalThis)) {
  Object.assign(globalThis, {
    ResizeObserver: function ResizeObserver() {
      return createResizeObserverStub();
    }
  });
}

/** 清掉可读的 CSRF Cookie，避免上一个用例播种的令牌影响下一个用例。 */
function clearCsrfCookie() {
  document.cookie = 'XSRF-TOKEN=; Max-Age=0; Path=/';
}

afterEach(() => {
  cleanup();
  clearCsrfCookie();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});
