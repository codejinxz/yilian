import { refreshToken, resetTokenRefresh } from '@skyroc/service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAccessToken } from '@/features/auth/token-store';
import { setRouter } from '@/features/router/router-ref';
import { antdAdapter } from '@/service/adapter';
import { resetAuthState } from '@/test/auth-reset';
import { type FetchMock, envelopeResponse, installFetchMock } from '@/test/http-mock';

const authEnvelope = (accessToken: string) => ({
  code: 0,
  data: { accessToken, expiresIn: 900, tokenType: 'Bearer', user: { id: '1', passwordChanged: true, role: 'ADMIN', username: 'admin' } },
  message: 'success'
});

/** 请求层续签失败后要通过 router 跳登录页，这里只记录导航意图。 */
function installRouterStub() {
  const navigate = vi.fn();
  setRouter({ navigate, state: { location: { href: '/audit-logs' } } } as unknown as Parameters<typeof setRouter>[0]);
  return navigate;
}

describe('请求层认证适配', () => {
  let mock: FetchMock;

  beforeEach(() => {
    resetAuthState();
    resetTokenRefresh();
    document.cookie = 'XSRF-TOKEN=csrf-cookie; Path=/';
    mock = installFetchMock();
  });

  it('[AC-2] 并发续签只发一次 refresh，结果写回内存 token', async () => {
    mock.respondWith(async () => envelopeResponse(200, authEnvelope('refreshed')));

    const results = await Promise.all([
      refreshToken(antdAdapter),
      refreshToken(antdAdapter),
      refreshToken(antdAdapter),
      refreshToken(antdAdapter)
    ]);

    expect(results).toEqual([true, true, true, true]);
    expect(mock.calls.filter(call => call.url === '/api/auth/refresh')).toHaveLength(1);
    expect(getAccessToken()).toBe('refreshed');
  });

  it('[AC-2] 续签被拒：清空内存 token 并跳转登出路由', async () => {
    const navigate = installRouterStub();
    mock.respondWith(() => envelopeResponse(401, { code: 40100, data: null, message: '请先登录' }));

    await expect(refreshToken(antdAdapter)).resolves.toBe(false);

    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith({ search: { redirect: '/audit-logs' }, to: '/login-out' });
  });
});
