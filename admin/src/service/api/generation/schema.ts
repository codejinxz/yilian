import { z } from 'zod';

import { idSchema } from '@/service/api/common';

/** 出题导入请求体：目标题库、待导入句子与可选审计原因。 */
export const generationImportRequestSchema = z.object({
  bankId: idSchema,
  items: z.array(z.record(z.string(), z.unknown())).min(1, '没有可导入的句子').max(500, '单批最多 500 行'),
  reason: z.string().trim().optional()
});

/** 出题导入请求类型。 */
export type GenerationImportRequest = z.infer<typeof generationImportRequestSchema>;
