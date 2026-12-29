import { request } from '@/service/request';

import {
  type BankCreateRequest,
  type BankDeleteRequest,
  type BankListQuery,
  type BankPage,
  type BankSentenceListQuery,
  type BankSentencePage,
  type BankStatusUpdateRequest,
  type BankUpdateRequest,
  type BankView,
  bankCreateRequestSchema,
  bankDeleteRequestSchema,
  bankPageSchema,
  bankSentencePageSchema,
  bankStatusUpdateRequestSchema,
  bankUpdateRequestSchema,
  bankViewSchema
} from './schema';
import { BANK_URLS } from './urls';

/**
 * 管理端题库列表，包含草稿、停用与回收站题库。
 * @param params 分页、关键字、状态与可见性筛选
 * @param signal 供 TanStack Query 在翻页或改筛选时取消旧请求
 * @returns 当前页题库与分页信息
 */
export function getAdminBanks(params: BankListQuery = {}, signal?: AbortSignal): Promise<BankPage> {
  return request<BankPage>({ params, signal, url: BANK_URLS.LIST }).then(data => bankPageSchema.parse(data));
}

/**
 * 新建官方题库：所有者为空，初始状态由服务端置为 DRAFT。
 * @param body 名称、说明与可见性
 * @returns 新建后的题库视图
 */
export function createAdminBank(body: BankCreateRequest): Promise<BankView> {
  return request<BankView>({
    data: bankCreateRequestSchema.parse(body),
    method: 'POST',
    url: BANK_URLS.LIST
  }).then(data => bankViewSchema.parse(data));
}

/**
 * 部分更新题库名称、说明、可见性或状态。
 * @param bankId 题库 id
 * @param body 待更新字段与可选审计原因
 * @returns 更新后的题库视图
 */
export function updateAdminBank(bankId: string, body: BankUpdateRequest): Promise<BankView> {
  return request<BankView>({
    data: bankUpdateRequestSchema.parse(body),
    method: 'PATCH',
    url: BANK_URLS.DETAIL(bankId)
  }).then(data => bankViewSchema.parse(data));
}

/**
 * 停用或恢复题库，原因随审计落库。
 * @param bankId 题库 id
 * @param body 目标状态与必填原因
 * @returns 更新后的题库视图
 */
export function updateAdminBankStatus(bankId: string, body: BankStatusUpdateRequest): Promise<BankView> {
  return request<BankView>({
    data: bankStatusUpdateRequestSchema.parse(body),
    method: 'PATCH',
    url: BANK_URLS.DETAIL(bankId)
  }).then(data => bankViewSchema.parse(data));
}

/**
 * 软删题库：状态流转到回收站，不物理删除题目。
 * @param bankId 题库 id
 * @param body 必填删除原因
 */
export async function deleteAdminBank(bankId: string, body: BankDeleteRequest): Promise<void> {
  await request<unknown>({
    data: bankDeleteRequestSchema.parse(body),
    method: 'DELETE',
    url: BANK_URLS.DETAIL(bankId)
  });
}

/**
 * 题库内管理端题目列表，包含草稿与回收站题目。
 * @param bankId 题库 id
 * @param params 分页、关键字与状态筛选
 * @param signal 供 TanStack Query 在翻页或改筛选时取消旧请求
 * @returns 当前页题目与分页信息
 */
export function getAdminBankSentences(
  bankId: string,
  params: BankSentenceListQuery = {},
  signal?: AbortSignal
): Promise<BankSentencePage> {
  return request<BankSentencePage>({
    params,
    signal,
    url: BANK_URLS.SENTENCES(bankId)
  }).then(data => bankSentencePageSchema.parse(data));
}
