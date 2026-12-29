import { z } from 'zod';

/** 服务端 ID 多数以字符串返回，部分旧接口可能为数字；两种输入都兼容，输出统一为 string。 */
export const idSchema = z
  .union([z.string().min(1), z.number().int().nonnegative()])
  .transform(value => String(value));

/** ISO-8601 时间字符串；具体格式由后端契约保证。 */
export const isoDateTimeSchema = z.string().min(1);

/** 题库可见性。 */
export const visibilitySchema = z.enum(['PUBLIC', 'PRIVATE']);

/** 内容生命周期状态。 */
export const contentStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'DISABLED', 'RECYCLED', 'ARCHIVED']);

/** 登录角色。 */
export const userRoleSchema = z.enum(['USER', 'ADMIN']);

/** 审计结果。 */
export const auditOutcomeSchema = z.enum(['SUCCESS', 'FAILURE']);

/** 异常日志模块，与后端错误模块枚举一致。 */
export const errorModuleSchema = z.enum(['account', 'content', 'practice', 'ai', 'admin', 'analytics', 'system']);

/** 申诉类型。 */
export const appealKindSchema = z.enum(['APPEAL', 'DISPUTE']);

/** 申诉状态。 */
export const appealStatusSchema = z.enum(['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN']);

/** 导入文件格式。 */
export const importFormatSchema = z.enum(['JSON', 'CSV']);

/** 导入批次状态。 */
export const importStatusSchema = z.enum([
  'PREVIEWING',
  'PREVIEWED',
  'COMMITTING',
  'COMMITTED',
  'FAILED',
  'ROLLED_BACK',
  'EXPIRED'
]);

/** 导入行状态。 */
export const importRowStatusSchema = z.enum(['VALID', 'INVALID', 'IMPORTED', 'SKIPPED']);

/** LLM Provider 协议。 */
export const llmProtocolSchema = z.enum(['anthropic-messages', 'openai-chat', 'openai-responses']);

/** 后端 page-based 分页信封：items 与分页元信息。 */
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

/** 把空串归为 undefined，供查询参数拼接使用。 */
export function emptyToUndefined(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}
