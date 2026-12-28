import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from '@/features/auth/token-store';
import { logoutRemoteFirst } from '@/features/auth/logout';
import { type FetchMock, envelopeResponse, headersOf, installFetchMock } from '@/test/http-mock';
import { resetAuthState } from '@/test/auth-reset';

describe('登出顺序', () => {
  let mock: FetchMock;

  beforeEach(() => {
    resetAuthState();
    document.cookie = 'XSRF-TOKEN=csrf-cookie; Path=/';
    mock = installFetchMock();
  });

  it('[AC-2] 先带 Authorization 请求后端吊销，再清本地态', async () => {
    const order: string[] = [];
    setAccessToken('about-to-logout');
    mock.respondWith(call => {
      order.push(`backend:${call.url}`);
      return envelopeResponse(200, { code: 0, data: null, message: '已退出登录' });
    });

    await logoutRemoteFirst(() => {
      order.push('local-clear');
    });

    expect(order).toEqual(['backend:/api/auth/logout', 'local-clear']);
    expect(mock.calls[0]?.init.method).toBe('POST');
    expect(headersOf(mock.calls[0]!.init).authorization).toBe('Bearer about-to-logout');
  });

  it('[AC-2] 后端已判定会话失效时仍然清本地态', async () => {
    const clearLocal = vi.fn();
    mock.respondWith(() => envelopeResponse(401, { code: 40100, data: null, message: '请先登录' }));

    await logoutRemoteFirst(clearLocal);

    expect(clearLocal).toHaveBeenCalledTimes(1);
  });
});
