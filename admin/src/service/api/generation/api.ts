import { request } from '@/service/request';

import { type ImportBatchView, importBatchViewSchema } from '../uploads/schema';
import { type GenerationImportRequest, generationImportRequestSchema } from './schema';
import { GENERATION_URLS } from './urls';

/**
 * 导入 AI 生成并经前端校验的句子；整批入库，指纹重复或任一行校验失败整批拒绝。
 * @param body 目标题库、待导入句子与可选审计原因
 * @returns 已提交的导入批次视图，用于展示导入结果
 */
export function importGeneratedSentences(body: GenerationImportRequest): Promise<ImportBatchView> {
  return request<ImportBatchView>({
    data: generationImportRequestSchema.parse(body),
    method: 'POST',
    url: GENERATION_URLS.IMPORT
  }).then(data => importBatchViewSchema.parse(data));
}
