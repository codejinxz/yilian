import type { PageResponse } from '@/service/api/common';
import { request } from '@/service/request';

import {
  type AdminAppeal,
  type AdminAppealDecisionRequest,
  type AdminAppealQuery,
  adminAppealDecisionRequestSchema,
  adminAppealPageSchema,
  adminAppealSchema
} from './schema';
import { APPEAL_URLS } from './urls';

/**
 * 申诉分页检索：行内含 AI 初裁意见、题目摘要与用户主张。
 * @param params 分页、状态与类型过滤
 * @param signal 供 TanStack Query 在翻页或改筛选时取消旧请求
 * @returns 当前页申诉行与分页信息
 */
export function getAdminAppeals(
  params: AdminAppealQuery = {},
  signal?: AbortSignal
): Promise<PageResponse<AdminAppeal>> {
  return request<PageResponse<AdminAppeal>>({ params, signal, url: APPEAL_URLS.LIST }).then(data =>
    adminAppealPageSchema.parse(data)
  );
}

/**
 * 申诉终审：仅 PENDING 可裁决；ACCEPTED 进入判分 overlay，REJECTED 不改题目。
 * @param appealId 申诉行 id
 * @param body 终审结论与必填理由
 * @returns 终审后的申诉行
 */
export function decideAdminAppeal(appealId: string, body: AdminAppealDecisionRequest): Promise<AdminAppeal> {
  return request<AdminAppeal>({
    data: adminAppealDecisionRequestSchema.parse(body),
    method: 'POST',
    url: APPEAL_URLS.DECISION(appealId)
  }).then(data => adminAppealSchema.parse(data));
}
