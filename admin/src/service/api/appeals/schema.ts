import { z } from 'zod';

import {
  appealKindSchema,
  appealStatusSchema,
  idSchema,
  isoDateTimeSchema,
  pageResponseSchema
} from '@/service/api/common';

/** 管理端申诉行：终审上下文含 AI 初裁意见、题目摘要与用户主张。 */
export const adminAppealSchema = z.object({
  annotationKey: z.string().min(1),
  attemptId: z.string().min(1),
  chunkIndex: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  decidedAt: isoDateTimeSchema.nullable(),
  decidedBy: z.string().nullable(),
  decisionReason: z.string().nullable(),
  decisionVerdict: z.string().nullable(),
  id: idSchema,
  kind: appealKindSchema,
  modelSnapshot: z.string().nullable(),
  promptVersionId: idSchema.nullable(),
  proposedAnswer: z.string().nullable(),
  reason: z.string().nullable(),
  sentenceId: z.string().min(1),
  sentenceZh: z.string().nullable(),
  status: appealStatusSchema,
  username: z.string().nullable()
});

/** 管理端申诉行类型。 */
export type AdminAppeal = z.infer<typeof adminAppealSchema>;

/** 管理端申诉分页响应。 */
export const adminAppealPageSchema = pageResponseSchema(adminAppealSchema);

/** 管理端申诉分页响应类型。 */
export type AdminAppealPage = z.infer<typeof adminAppealPageSchema>;

/** 管理端申诉检索参数：分页、状态与类型过滤。 */
export const adminAppealQuerySchema = z.object({
  kind: appealKindSchema.optional(),
  page: z.number().int().positive().optional(),
  size: z.number().int().positive().max(100).optional(),
  status: appealStatusSchema.optional()
});

/** 管理端申诉检索参数类型。 */
export type AdminAppealQuery = z.infer<typeof adminAppealQuerySchema>;

/** 申诉终审请求：仅 PENDING 可裁决，理由必填且不超过 500 字。 */
export const adminAppealDecisionRequestSchema = z.object({
  reason: z.string().trim().min(1, '请填写终审理由').max(500),
  status: z.enum(['ACCEPTED', 'REJECTED'])
});

/** 申诉终审请求类型。 */
export type AdminAppealDecisionRequest = z.infer<typeof adminAppealDecisionRequestSchema>;
