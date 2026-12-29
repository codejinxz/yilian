import { z } from 'zod';

import { isoDateTimeSchema, pageResponseSchema } from '@/service/api/common';

/** 运维页会话行：sessionId 为行主键，Cookie 凭据只出摘要。 */
export const opsSessionSchema = z.object({
  createdAt: isoDateTimeSchema,
  ip: z.string().nullable(),
  lastAccessedAt: isoDateTimeSchema,
  sessionDigest: z.string().min(1),
  sessionId: z.string().min(1),
  username: z.string().nullable()
});

/** 运维页会话行类型。 */
export type OpsSession = z.infer<typeof opsSessionSchema>;

/** 运维页会话分页响应。 */
export const opsSessionPageSchema = pageResponseSchema(opsSessionSchema);

/** 运维页会话分页响应类型。 */
export type OpsSessionPage = z.infer<typeof opsSessionPageSchema>;

/** 运维页会话列表查询参数。 */
export const opsSessionQuerySchema = z.object({
  page: z.number().int().positive().optional(),
  size: z.number().int().positive().max(100).optional()
});

/** 运维页会话列表查询参数类型。 */
export type OpsSessionQuery = z.infer<typeof opsSessionQuerySchema>;

/** 手动吊销会话请求：原因随审计落库。 */
export const opsRevokeSessionRequestSchema = z.object({
  reason: z.string().trim().optional()
});

/** 手动吊销会话请求类型。 */
export type OpsRevokeSessionRequest = z.infer<typeof opsRevokeSessionRequestSchema>;

/** 运维页限流计数投影行。 */
export const opsRateLimitSchema = z.object({
  count: z.number().int().nonnegative(),
  dimension: z.enum(['ip', 'account']),
  scene: z.string().min(1),
  target: z.string().min(1),
  windowSeconds: z.number().int().nonnegative().nullable()
});

/** 运维页限流计数投影行类型。 */
export type OpsRateLimit = z.infer<typeof opsRateLimitSchema>;

/** 运维页限流投影：Redis 不可用时 degraded 为 true 且 hint 给出提示。 */
export const opsRateLimitsSchema = z.object({
  degraded: z.boolean(),
  hint: z.string().nullable(),
  items: z.array(opsRateLimitSchema)
});

/** 运维页限流投影类型。 */
export type OpsRateLimits = z.infer<typeof opsRateLimitsSchema>;
