import { createAppRequest } from '@skyroc/service';

import { CSRF_HEADER, getCsrfToken } from '@/features/auth/csrf';
import { CSRF_INVALID_CODE, type Envelope } from '@/service/api-error';
import { API_BASE_URL } from '@/service/http';

import { antdAdapter } from '../adapter';

function isSafeMethod(method?: string) {
  return method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
}

/**
 * 后端信封用 `message` 承载可展示文案，Skyroc 请求层读的是 `msg`；
 * 解析响应时补一个同值的 `msg`，只为让请求层的错误提示拿到后端文案，不改变对外契约。
 */
function normalizeBackendResponse(data: unknown) {
  if (typeof data !== 'string') {
    return data;
  }
  try {
    const json = JSON.parse(data);
    if (json && typeof json === 'object' && json.msg === undefined && typeof json.message === 'string') {
      json.msg = json.message;
    }
    return json;
  } catch {
    return data;
  }
}

function readBackendCode(error: unknown): number {
  const response = (error as { response?: { data?: Partial<Envelope> } })?.response;
  const code = response?.data?.code;
  return typeof code === 'number' ? code : Number(code);
}

/**
 * 业务接口的统一请求实例：同源 /api、带 Cookie、自动附带 Bearer 与 CSRF、40100 自动续签重试。
 * @param config axios 请求配置：url（相对 /api）、method、params、data、signal 等
 * @returns 响应信封解出的 data；不做运行时 schema 校验（schema 由调用方 parse），业务失败抛 AxiosError
 */
export const request = createAppRequest({
  adapter: antdAdapter,
  axiosConfig: {
    baseURL: API_BASE_URL,
    transformResponse: [normalizeBackendResponse],
    withCredentials: true
  },
  codes: {
    expiredToken: ['40100'],
    logout: [],
    modalLogout: [],
    success: '0'
  },
  async sealRequest(config) {
    if (!isSafeMethod(config.method)) {
      config.headers.set(CSRF_HEADER, await getCsrfToken());
    }
    return config;
  },
  retry: {
    retries: 1,
    // CSRF 令牌随会话轮换失效（40301）：换新令牌后原请求重试一次
    async retryCondition(error) {
      if (readBackendCode(error) !== CSRF_INVALID_CODE) {
        return false;
      }
      await getCsrfToken(true);
      return true;
    }
  }
});
