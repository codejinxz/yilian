import type { PageResponse } from '@/service/api/common';
import { request } from '@/service/request';

import {
  type AdminSentence,
  type AdminSentenceListQuery,
  type SentenceBulkMoveRequest,
  type SentenceBulkMoveResult,
  type SentenceBulkStatusRequest,
  type SentenceBulkStatusResult,
  type SentenceDetailUpdateRequest,
  type SentenceStatusUpdateRequest,
  adminSentencePageSchema,
  adminSentenceSchema,
  sentenceBulkMoveRequestSchema,
  sentenceBulkMoveResultSchema,
  sentenceBulkStatusRequestSchema,
  sentenceBulkStatusResultSchema,
  sentenceDetailUpdateRequestSchema,
  sentenceStatusUpdateRequestSchema
} from './schema';
import { SENTENCE_URLS } from './urls';

/**
 * 跨题库题目列表；不传 status 时隐藏回收站，显式传 RECYCLED 才返回回收站题目。
 * @param params 分页、关键字、题库、难度与状态筛选
 * @param signal 供 TanStack Query 在翻页或改筛选时取消旧请求
 * @returns 当前页题目与分页信息
 */
export function getAdminSentences(
  params: AdminSentenceListQuery = {},
  signal?: AbortSignal
): Promise<PageResponse<AdminSentence>> {
  return request<PageResponse<AdminSentence>>({ params, signal, url: SENTENCE_URLS.LIST }).then(data =>
    adminSentencePageSchema.parse(data)
  );
}

/**
 * 批量变更题目状态，单事务并写一条审计。
 * @param body 题目 id 列表、目标状态与必填原因
 * @returns 实际改变的题目数
 */
export function bulkUpdateSentenceStatus(body: SentenceBulkStatusRequest): Promise<SentenceBulkStatusResult> {
  return request<SentenceBulkStatusResult>({
    data: sentenceBulkStatusRequestSchema.parse(body),
    method: 'POST',
    url: SENTENCE_URLS.BULK_STATUS
  }).then(data => sentenceBulkStatusResultSchema.parse(data));
}

/**
 * 批量移动题目到另一题库，单事务并写一条审计。
 * @param body 题目 id 列表、目标题库与必填原因
 * @returns 实际移动的题目数
 */
export function bulkMoveSentences(body: SentenceBulkMoveRequest): Promise<SentenceBulkMoveResult> {
  return request<SentenceBulkMoveResult>({
    data: sentenceBulkMoveRequestSchema.parse(body),
    method: 'POST',
    url: SENTENCE_URLS.BULK_MOVE
  }).then(data => sentenceBulkMoveResultSchema.parse(data));
}

/**
 * 停用、恢复或回收单题，恢复时清除软删标记。
 * @param sentenceId 题目 id
 * @param body 目标状态与必填原因
 * @returns 更新后的题目视图
 */
export function updateSentenceStatus(
  sentenceId: string,
  body: SentenceStatusUpdateRequest
): Promise<AdminSentence> {
  return request<AdminSentence>({
    data: sentenceStatusUpdateRequestSchema.parse(body),
    method: 'PATCH',
    url: SENTENCE_URLS.STATUS(sentenceId)
  }).then(data => adminSentenceSchema.parse(data));
}

/**
 * 行内编辑题目可变字段：中文、难度、标签、解析落新版本，归属题库与状态走元字段流转。
 * @param sentenceId 题目 id
 * @param body 待更新字段与可选审计原因
 * @returns 更新后的题目视图
 */
export function updateSentenceDetail(
  sentenceId: string,
  body: SentenceDetailUpdateRequest
): Promise<AdminSentence> {
  return request<AdminSentence>({
    data: sentenceDetailUpdateRequestSchema.parse(body),
    method: 'PATCH',
    url: SENTENCE_URLS.DETAIL(sentenceId)
  }).then(data => adminSentenceSchema.parse(data));
}
