import { z } from 'zod';

import { idSchema } from '../auth/schema';

/** 操作日志行：审计表原样出，不含 detail；可空字段允许 null。 */
export const auditLogSchema = z.object({
  action: z.string().min(1),
  actorId: idSchema.nullable(),
  actorName: z.string().min(1),
  // 角色是写入审计时的快照文本，系统触发的动作会是 SYSTEM，不能按登录角色的枚举收紧
  actorRole: z.string().nullable(),
  clientIp: z.string().nullable(),
  createdAt: z.string().min(1),
  durationMs: z.number().int().nullable(),
  id: idSchema,
  module: z.string().min(1),
  outcome: z.enum(['FAILURE', 'SUCCESS']),
  reason: z.string().nullable(),
  targetId: z.string().nullable(),
  targetType: z.string().nullable()
});

/** 从 auditLogSchema 推导出的操作日志行类型。 */
export type AuditLog = z.infer<typeof auditLogSchema>;

/**
 * 后端 page-based 分页信封。
 * @param item 单条记录 schema
 * @returns 校验分页响应体的 schema
 */
export function pageResponseSchema<T extends z.ZodType>(item: T) {
  return z.object({
    hasNext: z.boolean(),
    items: z.array(item),
    page: z.number().int().positive(),
    size: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative()
  });
}

/** 分页响应体：当前页记录与分页元信息。 */
export type PageResponse<T> = {
  hasNext: boolean;
  items: T[];
  page: number;
  size: number;
  total: number;
  totalPages: number;
};

/** 操作日志检索参数：from / to 为 YYYY-MM-DD（to 含当日），缺省时后端兜底近 30 天。 */
export const auditLogQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  keyword: z.string().trim().optional(),
  module: z.string().trim().optional(),
  page: z.number().int().positive(),
  size: z.number().int().positive().max(100),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
});

/** 从 auditLogQuerySchema 推导出的操作日志检索参数类型。 */
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
