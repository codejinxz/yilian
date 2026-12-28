import { vi } from 'vitest';

/** 一次被拦截的 fetch 调用：已解析的 url、init 与 JSON 请求体。 */
export interface CapturedCall {
  body: unknown;
  init: RequestInit;
  url: string;
}

type Responder = (call: CapturedCall) => Response | Promise<Response>;

export interface FetchMock {
  calls: CapturedCall[];
  fetchMock: ReturnType<typeof vi.fn>;
  /** 替换响应逻辑；默认返回成功空信封。 */
  respondWith(responder: Responder): void;
}

/** 构造一帧后端信封响应。 */
export function envelopeResponse(status: number, envelope: { code: number; data?: unknown; message: string }) {
  return new Response(JSON.stringify(envelope), {
    headers: { 'Content-Type': 'application/json' },
    status
  });
}

/** 把 RequestInit.headers（Headers 实例或普通键值对象）规范成小写键的对象，便于断言请求头。 */
export function headersOf(init: RequestInit): Record<string, string> {
  const source = init.headers;
  const entries = source instanceof Headers ? [...source.entries()] : Object.entries(source ?? {});
  return Object.fromEntries(entries.map(([key, value]) => [key.toLowerCase(), String(value)]));
}

/** 默认应答：成功空信封；用例按需用 respondWith 替换。 */
const respondSuccess: Responder = () => envelopeResponse(200, { code: 0, data: null, message: 'success' });

/**
 * 安装 fetch 桩：只替换网络边界，被测的请求拼装、CSRF、重试逻辑照常执行。
 * 用例在 afterEach 里 `vi.unstubAllGlobals()` 还原。
 */
export function installFetchMock(): FetchMock {
  const calls: CapturedCall[] = [];
  let responder: Responder = respondSuccess;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: CapturedCall = {
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      init: init ?? {},
      url: typeof input === 'string' ? input : input.toString()
    };
    calls.push(call);
    return responder(call);
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    fetchMock,
    respondWith(next: Responder) {
      responder = next;
    }
  };
}
