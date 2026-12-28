import { z } from 'zod';

/** 后端统一响应信封：`code=0` 是唯一成功判据，`data` 无数据时为 null。 */
export const envelopeSchema = z.object({
  code: z.number().int(),
  data: z.unknown().nullable().optional(),
  message: z.string()
});

/** 从 envelopeSchema 推导出的响应信封类型。 */
export type Envelope = z.infer<typeof envelopeSchema>;

/** CSRF 令牌无效的业务码（40301）：换新令牌后可重试一次。 */
export const CSRF_INVALID_CODE = 40301;

/** 不可解析信封的兜底业务码；后端业务码都是 5 位正数，-1 不会与它们冲突。 */
const UNPARSEABLE_ENVELOPE_CODE = -1;

/** 构造 ApiError 所需的字段：业务码、信封 data、展示文案与 HTTP 状态码。 */
export interface ApiErrorOptions {
  /** 信封里的业务码；信封不可解析时为 -1。 */
  code: number;
  /** 信封里的 data；页面按业务码分支时从这里取载荷（例如 40305 的 challengeToken）。 */
  data?: unknown;
  /** 可直接展示的中文文案；只用于展示，不当作协议。 */
  message: string;
  /** HTTP 状态码，表示成功 / 失败的大类。 */
  status: number;
}

/** 后端返回的业务错误：保留 HTTP 状态、业务码与信封 data。 */
export class ApiError extends Error {
  readonly code: number;
  readonly data: unknown;
  readonly status: number;

  constructor(options: ApiErrorOptions) {
    super(options.message);
    this.name = 'ApiError';
    this.code = options.code;
    this.data = options.data ?? null;
    this.status = options.status;
  }
}

/**
 * 把任意响应体收敛为 ApiError；信封不可解析时给通用文案，不把原始内容透给界面。
 * @param status HTTP 状态码
 * @param body 原始响应体
 * @returns 带业务码、data、文案与 HTTP 状态的 ApiError
 */
export function toApiError(status: number, body: unknown): ApiError {
  const parsed = envelopeSchema.safeParse(body);
  if (parsed.success) {
    return new ApiError({
      code: parsed.data.code,
      data: parsed.data.data ?? null,
      message: parsed.data.message,
      status
    });
  }
  return new ApiError({ code: UNPARSEABLE_ENVELOPE_CODE, message: '服务响应异常，请稍后重试', status });
}

/**
 * 解析并校验一帧信封；非 0 业务码与不可解析的信封都抛 ApiError。
 * @param status HTTP 状态码
 * @param body 原始响应体
 * @param schema 对信封 data 的运行时校验
 * @returns 校验后的 data
 * @throws ApiError 信封不可解析或业务码非 0
 * @throws ZodError data 不符合 schema
 */
export function parseEnvelope<T>(status: number, body: unknown, schema: z.ZodType<T>): T {
  const envelope = envelopeSchema.safeParse(body);
  if (!envelope.success) {
    throw toApiError(status, body);
  }
  if (envelope.data.code !== 0) {
    throw new ApiError({
      code: envelope.data.code,
      data: envelope.data.data ?? null,
      message: envelope.data.message,
      status
    });
  }
  return schema.parse(envelope.data.data ?? null);
}
