import { beforeEach, describe, expect, it } from 'vitest';

import { getCsrfToken } from '@/features/auth/csrf';
import { type FetchMock, envelopeResponse, installFetchMock } from '@/test/http-mock';
import { resetAuthState } from '@/test/auth-reset';

const csrfEnvelope = (token: string) => ({ code: 0, data: { headerName: 'X-XSRF-TOKEN', parameterName: '_csrf', token }, message: 'success' });

describe('CSRF 令牌', () => {
  let mock: FetchMock;

  beforeEach(() => {
    resetAuthState();
    mock = installFetchMock();
  });

  it('[AC-2] 优先读可读 Cookie，不发请求', async () => {
    document.cookie = 'XSRF-TOKEN=from-cookie; Path=/';

    await expect(getCsrfToken()).resolves.toBe('from-cookie');
    expect(mock.fetchMock).not.toHaveBeenCalled();
  });

  it('[AC-2] Cookie 缺失时向服务端申请，并发请求共用同一次申请', async () => {
    mock.respondWith(() => envelopeResponse(200, csrfEnvelope('server-token')));

    const tokens = await Promise.all([getCsrfToken(), getCsrfToken(), getCsrfToken()]);

    expect(tokens).toEqual(['server-token', 'server-token', 'server-token']);
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0]?.url).toBe('/api/auth/csrf');
    expect(mock.calls[0]?.init.credentials).toBe('include');
  });

  it('[AC-2] 强制刷新时丢弃 Cookie 重新申请', async () => {
    document.cookie = 'XSRF-TOKEN=stale; Path=/';
    mock.respondWith(() => envelopeResponse(200, csrfEnvelope('fresh')));

    await expect(getCsrfToken(true)).resolves.toBe('fresh');
    expect(mock.fetchMock).toHaveBeenCalledTimes(1);
  });
});
