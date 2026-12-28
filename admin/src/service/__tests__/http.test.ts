import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { getAccessToken, setAccessToken } from '@/features/auth/token-store';
import { ApiError } from '@/service/api-error';
import { request } from '@/service/http';
import { resetAuthState } from '@/test/auth-reset';
import { type FetchMock, envelopeResponse, headersOf, installFetchMock } from '@/test/http-mock';

const idSchema = z.object({ id: z.number() });

describe('认证端点请求层', () => {
  let mock: FetchMock;

  beforeEach(() => {
    resetAuthState();
    document.cookie = 'XSRF-TOKEN=csrf-cookie; Path=/';
    mock = installFetchMock();
  });

  it('[AC-2] GET：携带 Bearer，查询串不含空值，不带 CSRF', async () => {
    setAccessToken('abc');
    mock.respondWith(() => envelopeResponse(200, { code: 0, data: { id: 7 }, message: 'success' }));

    const data = await request('/auth/me', {
      method: 'GET',
      params: { from: null, keyword: '', module: undefined, page: 1 },
      schema: idSchema
    });

    expect(data).toEqual({ id: 7 });
    expect(mock.calls[0]?.url).toBe('/api/auth/me?page=1');
    expect(mock.calls[0]?.init.credentials).toBe('include');
    const headers = headersOf(mock.calls[0]!.init);
    expect(headers.authorization).toBe('Bearer abc');
    expect(headers).not.toHaveProperty('x-xsrf-token');
  });

  it('[AC-2] POST：携带 CSRF 与 JSON 请求体；无 token 时不带 Authorization', async () => {
    mock.respondWith(() => envelopeResponse(200, { code: 0, data: { id: 1 }, message: 'success' }));

    await request('/auth/login', { body: { password: 'p', username: 'u' }, method: 'POST', schema: idSchema });

    const headers = headersOf(mock.calls[0]!.init);
    expect(headers['content-type']).toBe('application/json');
    expect(headers['x-xsrf-token']).toBe('csrf-cookie');
    expect(headers).not.toHaveProperty('authorization');
    expect(mock.calls[0]?.body).toEqual({ password: 'p', username: 'u' });
  });

  it('[AC-2] 遇 40301：换新 CSRF 后把原请求重试一次并携带新令牌', async () => {
    let logoutCalls = 0;
    mock.respondWith(call => {
      if (call.url.endsWith('/auth/csrf')) {
        document.cookie = 'XSRF-TOKEN=fresh-csrf; Path=/';
        return envelopeResponse(200, { code: 0, data: { token: 'fresh-csrf' }, message: 'success' });
      }
      logoutCalls += 1;
      return logoutCalls === 1
        ? envelopeResponse(403, { code: 40301, data: null, message: 'CSRF 令牌无效' })
        : envelopeResponse(200, { code: 0, data: { id: 1 }, message: 'success' });
    });

    const data = await request('/auth/logout', { method: 'POST', schema: idSchema });

    expect(data).toEqual({ id: 1 });
    expect(mock.calls.map(call => call.url)).toEqual(['/api/auth/logout', '/api/auth/csrf', '/api/auth/logout']);
    expect(headersOf(mock.calls[0]!.init)['x-xsrf-token']).toBe('csrf-cookie');
    expect(headersOf(mock.calls[2]!.init)['x-xsrf-token']).toBe('fresh-csrf');
  });

  it('[AC-2] 连续 40301 只重试一次，随后抛出业务错误', async () => {
    mock.respondWith(call => {
      if (call.url.endsWith('/auth/csrf')) {
        document.cookie = 'XSRF-TOKEN=fresh-csrf; Path=/';
        return envelopeResponse(200, { code: 0, data: { token: 'fresh-csrf' }, message: 'success' });
      }
      return envelopeResponse(403, { code: 40301, data: null, message: 'CSRF 令牌无效' });
    });

    const error = await request('/auth/logout', { method: 'POST', schema: idSchema }).catch(reason => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe(40301);
    expect(mock.calls.filter(call => call.url.endsWith('/auth/logout'))).toHaveLength(2);
    expect(mock.calls.filter(call => call.url.endsWith('/auth/csrf'))).toHaveLength(1);
  });

  it('[AC-2] 业务码非 0：抛 ApiError 并保留 code 与 data', async () => {
    mock.respondWith(() =>
      envelopeResponse(403, {
        code: 40305,
        data: { challengeToken: 'challenge-1', expiresIn: 300 },
        message: '需要两步验证'
      })
    );

    const error = await request('/auth/login', { method: 'POST', schema: idSchema }).catch(reason => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe(40305);
    expect(error.status).toBe(403);
    expect(error.message).toBe('需要两步验证');
    expect(error.data).toEqual({ challengeToken: 'challenge-1', expiresIn: 300 });
  });

  it('[AC-2] 信封不可解析：给通用错误，不透出原始内容', async () => {
    mock.respondWith(() => new Response('<html>bad gateway</html>', { status: 502 }));

    const error = await request('/auth/me', { method: 'GET', schema: idSchema }).catch(reason => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe(-1);
    expect(error.status).toBe(502);
    expect(error.message).toBe('服务响应异常，请稍后重试');
    expect(error.message).not.toContain('bad gateway');
  });

  it('[AC-2] data 不符合 schema 时抛出，不把脏数据交给页面', async () => {
    mock.respondWith(() => envelopeResponse(200, { code: 0, data: { id: 'not-a-number' }, message: 'success' }));

    await expect(request('/auth/me', { method: 'GET', schema: idSchema })).rejects.toThrow();
    expect(getAccessToken()).toBeNull();
  });
});
