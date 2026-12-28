import { z } from 'zod';

import { parseEnvelope, toApiError } from '@/service/api-error';

/** CSRF 请求头名，与后端 `CsrfTokenResponse.headerName` 一致。 */
export const CSRF_HEADER = 'X-XSRF-TOKEN';

/** 可读的 CSRF Cookie 名：由 `GET /api/auth/csrf` 播种，HttpOnly=false 供前端读取。 */
const CSRF_COOKIE_NAME = 'XSRF-TOKEN';

const API_BASE_URL = import.meta.env.VITE_SERVICE_BASE_URL;

const csrfTokenSchema = z.object({ token: z.string().min(1) });

let csrfRequest: Promise<string> | null = null;

function readCsrfCookie(): string | null {
  const prefix = `${CSRF_COOKIE_NAME}=`;
  const part = document.cookie
    .split(';')
    .map(item => item.trim())
    .find(item => item.startsWith(prefix));
  return part ? decodeURIComponent(part.slice(prefix.length)) : null;
}

/** 向服务端申请 CSRF token；服务端同时把它写进可读 Cookie，后续请求直接读 Cookie。 */
async function requestCsrfToken(): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/auth/csrf`, {
    credentials: 'include',
    headers: { Accept: 'application/json' }
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw toApiError(response.status, body);
  }
  return parseEnvelope(response.status, body, csrfTokenSchema).token;
}

/**
 * 读取 CSRF token：优先用可读 Cookie，Cookie 缺失或要求强制刷新时向服务端申请。
 * 同一时刻只发一次申请，并发的非 GET 请求共用结果。
 * @param forceRefresh 收到 40301 后置 true：丢弃 Cookie 重新播种
 * @returns 可放入 X-XSRF-TOKEN 请求头的 token
 */
export async function getCsrfToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    const cached = readCsrfCookie();
    if (cached) {
      return cached;
    }
  }
  csrfRequest ??= requestCsrfToken().finally(() => {
    csrfRequest = null;
  });
  return csrfRequest;
}
