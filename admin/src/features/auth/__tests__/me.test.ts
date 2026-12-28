import { beforeEach, describe, expect, it } from 'vitest';

import { applyAccessToken } from '@/features/auth/auth-state';
import { getAccessToken } from '@/features/auth/token-store';
import { fetchGetUserInfo } from '@/service/api';
import { resetAuthState } from '@/test/auth-reset';
import { type FetchMock, envelopeResponse, installFetchMock } from '@/test/http-mock';

const meResponse = { code: 0, data: { id: '1', passwordChanged: true, role: 'ADMIN', username: 'admin' }, message: 'success' };
const refreshResponse = {
  code: 0,
  data: {
    accessToken: 'renewed-token',
    expiresIn: 900,
    tokenType: 'Bearer',
    user: { id: '1', passwordChanged: true, role: 'ADMIN', username: 'admin' }
  },
  message: 'success'
};

describe('当前用户查询的续签', () => {
  let mock: FetchMock;

  beforeEach(() => {
    resetAuthState();
    document.cookie = 'XSRF-TOKEN=csrf-cookie; Path=/';
    mock = installFetchMock();
  });

  it('[AC-2] /auth/me 返回 40100 时续签一次并重试', async () => {
    applyAccessToken('stale-token');
    let meCalls = 0;
    mock.respondWith(call => {
      if (call.url === '/api/auth/refresh') {
        return envelopeResponse(200, refreshResponse);
      }
      meCalls += 1;
      return meCalls === 1
        ? envelopeResponse(401, { code: 40100, data: null, message: '请先登录' })
        : envelopeResponse(200, meResponse);
    });

    const info = await fetchGetUserInfo();

    expect(info).toEqual({ buttons: [], nickname: 'admin', roles: ['ADMIN'], userId: '1', userName: 'admin' });
    expect(mock.calls.map(call => call.url)).toEqual(['/api/auth/me', '/api/auth/refresh', '/api/auth/me']);
    expect(getAccessToken()).toBe('renewed-token');
  });

  it('[AC-2] 没有内存 token 时不发请求，直接返回 null', async () => {
    await expect(fetchGetUserInfo()).resolves.toBeNull();
    expect(mock.fetchMock).not.toHaveBeenCalled();
  });
});
