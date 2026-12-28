import { resetTokenRefresh } from '@skyroc/service';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { applyAccessToken } from '@/features/auth/auth-state';
import { getAccessToken } from '@/features/auth/token-store';
import { setRouter } from '@/features/router/router-ref';
import { request } from '@/service/request';
import { resetAuthState } from '@/test/auth-reset';
import { type FetchMock, envelopeResponse, installFetchMock } from '@/test/http-mock';

const SUCCESS_DATA = { items: [], page: 1, size: 20, total: 0, totalPages: 0, hasNext: false };

/** 构造 axios 自定义 adapter 的响应；data 用 JSON 字符串走一遍 transformResponse。 */
function axiosReply(config: unknown, status: number, envelope: { code: number; data?: unknown; message: string }) {
  return {
    config,
    data: JSON.stringify(envelope),
    headers: { 'content-type': 'application/json' },
    request: {},
    status,
    statusText: status === 200 ? 'OK' : 'Error'
  };
}

function headerOf(config: { headers?: { get?: (name: string) => unknown } }, name: string): string | null {
  const value = config.headers?.get?.(name);
  return value === null || value === undefined ? null : String(value);
}

type AdapterConfig = { headers?: { get?: (name: string) => unknown } };

/** 以旧 token 发出的请求一律回 40100，续签后的请求回成功。 */
function createTokenAwareAdapter(seenAuth: Array<string | null>) {
  return async (config: AdapterConfig) => {
    const auth = headerOf(config, 'Authorization');
    seenAuth.push(auth);
    return auth === 'Bearer stale-token'
      ? axiosReply(config, 401, { code: 40100, data: null, message: '请先登录' })
      : axiosReply(config, 200, { code: 0, data: SUCCESS_DATA, message: 'success' });
  };
}

const alwaysUnauthorizedAdapter = async (config: unknown) =>
  axiosReply(config, 401, { code: 40100, data: null, message: '请先登录' });

function installRouterStub() {
  const navigate = vi.fn();
  setRouter({ navigate, state: { location: { href: '/audit-logs' } } } as unknown as Parameters<typeof setRouter>[0]);
  return navigate;
}

describe('业务请求层的会话续签', () => {
  let mock: FetchMock;

  beforeEach(() => {
    resetAuthState();
    resetTokenRefresh();
    document.cookie = 'XSRF-TOKEN=csrf-cookie; Path=/';
    mock = installFetchMock();
  });

  it('[AC-2] 并发请求收到 40100 时只续签一次，并用新 token 重试原请求', async () => {
    applyAccessToken('stale-token');
    mock.respondWith(call => {
      if (call.url === '/api/auth/refresh') {
        return envelopeResponse(200, {
          code: 0,
          data: {
            accessToken: 'renewed-token',
            expiresIn: 900,
            tokenType: 'Bearer',
            user: { id: '1', passwordChanged: true, role: 'ADMIN', username: 'admin' }
          },
          message: 'success'
        });
      }
      return envelopeResponse(200, { code: 0, data: null, message: 'success' });
    });

    const seenAuth: Array<string | null> = [];
    const adapter = createTokenAwareAdapter(seenAuth);

    const [first, second] = await Promise.all([
      request({ adapter: adapter as never, url: '/admin/audit-logs', params: { page: 1, size: 20 } }),
      request({ adapter: adapter as never, url: '/admin/audit-logs', params: { page: 2, size: 20 } })
    ]);

    expect(first).toEqual(SUCCESS_DATA);
    expect(second).toEqual(SUCCESS_DATA);
    expect(mock.calls.filter(call => call.url === '/api/auth/refresh')).toHaveLength(1);
    expect(seenAuth.filter(value => value === 'Bearer stale-token')).toHaveLength(2);
    expect(seenAuth.filter(value => value === 'Bearer renewed-token')).toHaveLength(2);
    expect(getAccessToken()).toBe('renewed-token');
  });

  it('[AC-2] 续签失败时清空内存 token 并跳转登出路由', async () => {
    const navigate = installRouterStub();
    applyAccessToken('stale-token');
    mock.respondWith(() => envelopeResponse(401, { code: 40100, data: null, message: '请先登录' }));

    await expect(request({ adapter: alwaysUnauthorizedAdapter as never, url: '/admin/audit-logs' })).rejects.toThrow();

    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith({ search: { redirect: '/audit-logs' }, to: '/login-out' });
  });
});
