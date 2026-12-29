import { z } from 'zod';

import { contentStatusSchema, idSchema, pageResponseSchema } from '@/service/api/common';

import { bankSentenceSchema } from '../banks/schema';

/** 管理端跨题库题目视图：在题目快照上补充归属题库。 */
export const adminSentenceSchema = bankSentenceSchema.extend({
  bankId: idSchema
});

/** 管理端跨题库题目类型。 */
export type AdminSentence = z.infer<typeof adminSentenceSchema>;

/** 管理端题目分页响应 schema。 */
export const adminSentencePageSchema = pageResponseSchema(adminSentenceSchema);

/** 跨题库题目列表查询条件。 */
export const adminSentenceListQuerySchema = z.object({
  bankId: idSchema.optional(),
  keyword: z.string().trim().optional(),
  level: z.string().trim().optional(),
  page: z.number().int().positive().optional(),
  size: z.number().int().positive().max(100).optional(),
  status: contentStatusSchema.optional()
});

/** 跨题库题目列表查询类型。 */
export type AdminSentenceListQuery = z.infer<typeof adminSentenceListQuerySchema>;

/** 批量变更题目状态请求体。 */
export const sentenceBulkStatusRequestSchema = z.object({
  ids: z.array(idSchema).min(1, '请先选择题目').max(500, '批量操作一次最多 500 条'),
  reason: z.string().trim().min(1, '批量操作必须填写原因').max(255, '原因最多 255 个字符'),
  status: contentStatusSchema
});

/** 批量变更题目状态请求类型。 */
export type SentenceBulkStatusRequest = z.infer<typeof sentenceBulkStatusRequestSchema>;

/** 批量变更题目状态响应 schema；updated 只计实际改变的题目。 */
export const sentenceBulkStatusResultSchema = z.object({
  updated: z.number().int().nonnegative()
});

/** 批量变更题目状态响应类型。 */
export type SentenceBulkStatusResult = z.infer<typeof sentenceBulkStatusResultSchema>;

/** 批量移动题目请求体。 */
export const sentenceBulkMoveRequestSchema = z.object({
  bankId: idSchema,
  ids: z.array(idSchema).min(1, '请先选择题目').max(500, '批量操作一次最多 500 条'),
  reason: z.string().trim().min(1, '批量操作必须填写原因').max(255, '原因最多 255 个字符')
});

/** 批量移动题目请求类型。 */
export type SentenceBulkMoveRequest = z.infer<typeof sentenceBulkMoveRequestSchema>;

/** 批量移动题目响应 schema；moved 只计实际移动的题目。 */
export const sentenceBulkMoveResultSchema = z.object({
  moved: z.number().int().nonnegative()
});

/** 批量移动题目响应类型。 */
export type SentenceBulkMoveResult = z.infer<typeof sentenceBulkMoveResultSchema>;

/** 单题状态流转请求体。 */
export const sentenceStatusUpdateRequestSchema = z.object({
  reason: z.string().trim().min(1, '请填写原因').max(255, '原因最多 255 个字符'),
  status: contentStatusSchema
});

/** 单题状态流转请求类型。 */
export type SentenceStatusUpdateRequest = z.infer<typeof sentenceStatusUpdateRequestSchema>;

/** 行内编辑题目请求体；参考译文、语块与挖空不可经此修改。 */
export const sentenceDetailUpdateRequestSchema = z.object({
  bankId: idSchema.optional(),
  level: z.string().trim().max(32, '难度最多 32 个字符').optional(),
  note: z.string().trim().max(1000, '解析最多 1000 个字符').optional(),
  reason: z.string().trim().max(255, '原因最多 255 个字符').optional(),
  status: contentStatusSchema.optional(),
  tags: z.array(z.string()).optional(),
  zh: z.string().trim().min(4, '中文需 4–255 个字符').max(255, '中文需 4–255 个字符').optional()
});

/** 行内编辑题目请求类型。 */
export type SentenceDetailUpdateRequest = z.infer<typeof sentenceDetailUpdateRequestSchema>;
