import { z } from 'zod';

import { contentStatusSchema, idSchema, pageResponseSchema, visibilitySchema } from '@/service/api/common';

/** 语块：index 为稳定下标，answers[0] 是规范答案。 */
export const chunkSchema = z.object({
  answers: z.array(z.string().min(1)).min(1),
  index: z.number().int().nonnegative(),
  note: z.string().nullable(),
  tag: z.string().nullable(),
  zh: z.string().min(1)
});

/** 从 chunkSchema 推导出的语块类型。 */
export type Chunk = z.infer<typeof chunkSchema>;

/** 管理端题目快照：与练习端题目视图同形，管理端列表恒带完整内容。 */
export const bankSentenceSchema = z.object({
  blank: z.array(z.number().int().nonnegative()).optional(),
  chunks: z.array(chunkSchema).optional(),
  deleted: z.boolean(),
  id: idSchema,
  ipa: z.string().optional(),
  level: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  questionVersion: z.number().int().positive(),
  ref: z.string().optional(),
  sentenceVersionId: idSchema,
  status: contentStatusSchema,
  tags: z.array(z.string()).optional(),
  version: z.number().int().nonnegative(),
  zh: z.string().optional()
});

/** 管理端题目快照类型。 */
export type BankSentence = z.infer<typeof bankSentenceSchema>;

/** 题库内题目分页响应 schema。 */
export const bankSentencePageSchema = pageResponseSchema(bankSentenceSchema);

/** 题库内题目分页响应类型。 */
export type BankSentencePage = z.infer<typeof bankSentencePageSchema>;

/** 管理端题库视图：包含公开、私有与各生命周期状态。 */
export const bankViewSchema = z.object({
  description: z.string().nullable(),
  id: idSchema,
  name: z.string().min(1),
  ownerId: idSchema.nullable(),
  sentenceCount: z.number().int().nonnegative(),
  status: contentStatusSchema,
  version: z.number().int().nonnegative(),
  visibility: visibilitySchema
});

/** 管理端题库视图类型。 */
export type BankView = z.infer<typeof bankViewSchema>;

/** 题库分页响应 schema。 */
export const bankPageSchema = pageResponseSchema(bankViewSchema);

/** 题库分页响应类型。 */
export type BankPage = z.infer<typeof bankPageSchema>;

/** 管理端题库列表查询条件。 */
export const bankListQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  page: z.number().int().positive().optional(),
  size: z.number().int().positive().max(100).optional(),
  status: contentStatusSchema.optional(),
  visibility: visibilitySchema.optional()
});

/** 管理端题库列表查询类型。 */
export type BankListQuery = z.infer<typeof bankListQuerySchema>;

/** 管理端题库内题目列表查询条件。 */
export const bankSentenceListQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  page: z.number().int().positive().optional(),
  size: z.number().int().positive().max(100).optional(),
  status: contentStatusSchema.optional()
});

/** 管理端题库内题目列表查询类型。 */
export type BankSentenceListQuery = z.infer<typeof bankSentenceListQuerySchema>;

/** 新建题库请求体；description 省略或为 null 时表示不设置说明。 */
export const bankCreateRequestSchema = z.object({
  description: z.string().trim().max(500, '说明最多 500 个字符').nullable().optional(),
  name: z.string().trim().min(1, '请填写题库名称').max(128, '题库名称最多 128 个字符'),
  visibility: visibilitySchema
});

/** 新建题库请求体类型。 */
export type BankCreateRequest = z.infer<typeof bankCreateRequestSchema>;

/** 更新题库请求体；description 空串表示清空说明。 */
export const bankUpdateRequestSchema = z.object({
  description: z.string().trim().max(500, '说明最多 500 个字符').nullable().optional(),
  name: z.string().trim().min(1, '题库名称需 1–128 个字符').max(128, '题库名称需 1–128 个字符').optional(),
  reason: z.string().trim().max(255, '原因最多 255 个字符').optional(),
  status: contentStatusSchema.optional(),
  visibility: visibilitySchema.optional()
});

/** 更新题库请求体类型。 */
export type BankUpdateRequest = z.infer<typeof bankUpdateRequestSchema>;

/** 题库启停请求体：目标状态与必填审计原因。 */
export const bankStatusUpdateRequestSchema = z.object({
  reason: z.string().trim().min(1, '请填写原因').max(255, '原因最多 255 个字符'),
  status: contentStatusSchema
});

/** 题库启停请求体类型。 */
export type BankStatusUpdateRequest = z.infer<typeof bankStatusUpdateRequestSchema>;

/** 软删题库请求体：必须填写删除原因。 */
export const bankDeleteRequestSchema = z.object({
  reason: z.string().trim().min(1, '请填写删除原因').max(255, '原因最多 255 个字符')
});

/** 软删题库请求体类型。 */
export type BankDeleteRequest = z.infer<typeof bankDeleteRequestSchema>;
