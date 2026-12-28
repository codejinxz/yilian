import { beforeEach, describe, expect, it } from 'vitest';

import { applyAccessToken, renewAccessToken, restoreSession } from '@/features/auth/auth-state';
import { getAccessToken } from '@/features/auth/token-store';
import { type FetchMock, envelopeResponse, headersOf, installFetchMock } from '@/test/http-mock';
import { resetAuthState } from '@/test/auth-reset';

const authEnvelope = (accessToken: string) => ({
  code: 0,
  data: { accessToken, expiresIn: 900, tokenType: 'Bearer', user: { id: '1', passwordChanged: true, role: 'ADMIN', username: 'admin' } },
  message: 'success'
});

describe('会话续签与冷启动恢复', () => {
  let mock: FetchMock;

  beforeEach(() => {
    resetAuthState();
    document.cookie = 'XSRF-TOKEN=csrf-cookie; Path=/';
    mock = installFetchMock();
  });

  it('[AC-2] 刷新成功：带 Cookie 与 CSRF 调 /auth/refresh，新 token 只进内存', async () => {
    mock.respondWith(() => envelopeResponse(200, authEnvelope('new-access')));

    await expect(renewAccessToken()).resolves.toBe(true);

    expect(getAccessToken()).toBe('new-access');
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0]?.url).toBe('/api/auth/refresh');
    expect(mock.calls[0]?.init.method).toBe('POST');
    expect(mock.calls[0]?.init.credentials).toBe('include');
    expect(headersOf(mock.calls[0]!.init)['x-xsrf-token']).toBe('csrf-cookie');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('[AC-2] 刷新被拒：返回 false，不留 token', async () => {
    mock.respondWith(() => envelopeResponse(401, { code: 40100, data: null, message: '请先登录' }));

    await expect(renewAccessToken()).resolves.toBe(false);
    expect(getAccessToken()).toBeNull();
  });

  it('[AC-2] 冷启动：无 token 时只刷新一次，失败结果缓存不重复请求', async () => {
    mock.respondWith(() => envelopeResponse(401, { code: 40100, data: null, message: '请先登录' }));

    await expect(restoreSession()).resolves.toBe(false);
    await expect(restoreSession()).resolves.toBe(false);

    expect(mock.calls).toHaveLength(1);
  });

  it('[AC-2] 冷启动并发调用共用同一次刷新', async () => {
    mock.respondWith(async () => envelopeResponse(200, authEnvelope('restored')));

    const results = await Promise.all([restoreSession(), restoreSession(), restoreSession()]);

    expect(results).toEqual([true, true, true]);
    expect(mock.calls).toHaveLength(1);
    expect(getAccessToken()).toBe('restored');
  });

  it('[AC-2] 已持有 token 时不再刷新；重新登录后失败缓存复位', async () => {
    mock.respondWith(() => envelopeResponse(401, { code: 40100, data: null, message: '请先登录' }));
    await expect(restoreSession()).resolves.toBe(false);

    applyAccessToken('after-login');

    await expect(restoreSession()).resolves.toBe(true);
    expect(mock.calls).toHaveLength(1);
  });
});
