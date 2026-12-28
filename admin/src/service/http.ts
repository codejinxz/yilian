import { z } from 'zod';

import { CSRF_HEADER, getCsrfToken } from '@/features/auth/csrf';
import { getAccessToken } from '@/features/auth/token-store';
import { ApiError, CSRF_INVALID_CODE, envelopeSchema, toApiError } from './api-error';

/** 同源 API 根：开发态由 Vite 代理转发，生产态由反向代理转发同源 /api。 */
export const API_BASE_URL = import.meta.env.VITE_SERVICE_BASE_URL;

/** 查询参数值；undefined、null 与空串会被过滤，不进查询串。 */
export type QueryParams = Record<string, string | number | boolean | null | undefined>;

type Method = 'GET' | 'POST';

interface RequestOptions {
  body?: unknown;
  params?: QueryParams;
  signal?: AbortSignal;
}

interface RequestSpec extends RequestOptions {
  method: Method;
  path: string;
  /** 是否已经因 40301 换过 CSRF 并重试过。 */
  retriedAfterCsrf: boolean;
}

/** 直接走 fetch 的请求选项：方法、信封 data 的校验 schema，以及可选的请求体、查询参数与中止信号。 */
export interface AuthRequestOptions<T> extends RequestOptions {
  method: Method;
  /** 对信封 data 的运行时校验。 */
  schema: z.ZodType<T>;
}

/**
 * 把对象转成查询串；undefined、null 与空串不出现在查询串里，避免后端收到空筛选。
 * @param params 待序列化的查询参数
 * @returns 以 ? 开头的查询串；没有有效参数时返回空串
 */
export function toSearchParams(params: QueryParams): string {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  const search = new URLSearchParams();
  for (const [key, value] of entries) {
    search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
}

/**
 * 带凭据地调用后端，并按 schema 校验、解出信封中的 data。
 * 直接走 fetch 而不经过应用请求层：认证端点需要拿到原始业务码与 data（例如 40305 的 challengeToken），
 * 失败时也不应由请求层弹全局提示。
 * @param path 相对 API 根的路径，以 / 开头
 * @param options 请求方法、data 校验 schema、请求体、查询参数与中止信号；非 GET 请求自动携带 CSRF
 * @returns 校验后的 data
 * @throws ApiError HTTP 失败、业务码非 0 或信封不可解析
 * @throws ZodError 信封 data 不符合 schema
 */
export async function request<T>(path: string, options: AuthRequestOptions<T>): Promise<T> {
  const spec: RequestSpec = { ...options, path, retriedAfterCsrf: false };
  return resolveResponse(await send(spec), spec, options.schema);
}

async function send(spec: RequestSpec): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const init: RequestInit = { credentials: 'include', headers, method: spec.method, signal: spec.signal };
  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (spec.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(spec.body);
  }
  if (spec.method !== 'GET') {
    headers[CSRF_HEADER] = await getCsrfToken();
  }
  return fetch(`${API_BASE_URL}${spec.path}${toSearchParams(spec.params ?? {})}`, init);
}

async function resolveResponse<T>(response: Response, spec: RequestSpec, schema: z.ZodType<T>): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  const envelope = envelopeSchema.safeParse(body);
  // CSRF 令牌随会话轮换而失效（HTTP 403 + 40301）：先于失败判定处理，换新令牌后把原请求重试一次
  const csrfRejected =
    envelope.success && envelope.data.code === CSRF_INVALID_CODE && spec.method !== 'GET' && !spec.retriedAfterCsrf;
  if (csrfRejected) {
    await getCsrfToken(true);
    const retried: RequestSpec = { ...spec, retriedAfterCsrf: true };
    return resolveResponse(await send(retried), retried, schema);
  }
  if (!response.ok || !envelope.success) {
    throw toApiError(response.status, body);
  }
  if (envelope.data.code !== 0) {
    throw new ApiError({
      code: envelope.data.code,
      data: envelope.data.data ?? null,
      message: envelope.data.message,
      status: response.status
    });
  }
  return schema.parse(envelope.data.data ?? null);
}
