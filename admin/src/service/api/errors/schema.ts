import { z } from 'zod';

import { errorModuleSchema, idSchema, isoDateTimeSchema, pageResponseSchema } from '@/service/api/common';

/** 异常日志列表行；列表不返回堆栈。 */
export const errorLogSchema = z.object({
  clientIp: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  exceptionClass: z.string(),
  id: idSchema,
  message: z.string().nullable(),
  module: errorModuleSchema,
  operator: z.string().nullable(),
  requestMethod: z.string().nullable(),
  requestPath: z.string().nullable(),
  traceId: z.string(),
  userId: idSchema.nullable()
});

/** 异常日志列表行类型。 */
export type ErrorLog = z.infer<typeof errorLogSchema>;

/** 异常日志详情：在列表行之上追加脱敏后的完整堆栈。 */
export const errorLogDetailSchema = errorLogSchema.extend({
  stackTrace: z.string().nullable()
});

/** 异常日志详情类型。 */
export type ErrorLogDetail = z.infer<typeof errorLogDetailSchema>;

/** 异常日志分页响应。 */
export const errorLogPageSchema = pageResponseSchema(errorLogSchema);

/** 异常日志分页响应类型。 */
export type ErrorLogPage = z.infer<typeof errorLogPageSchema>;

/** 异常日志检索参数；日期为 YYYY-MM-DD（to 含当日），缺省由服务端兜底近 30 天。 */
export const errorLogQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  keyword: z.string().trim().optional(),
  module: errorModuleSchema.optional(),
  page: z.number().int().positive().optional(),
  size: z.number().int().positive().max(100).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
});

/** 异常日志检索参数类型。 */
export type ErrorLogQuery = z.infer<typeof errorLogQuerySchema>;
