import type { PageResponse } from '@/service/api/common';
import { request } from '@/service/request';

import {
  type ImportBatchDetail,
  type ImportBatchDetailQuery,
  type ImportBatchListQuery,
  type ImportBatchView,
  type ImportPreview,
  type RollbackImportRequest,
  importBatchDetailSchema,
  importBatchPageSchema,
  importBatchViewSchema,
  importPreviewSchema,
  rollbackImportRequestSchema
} from './schema';
import { UPLOAD_URLS } from './urls';

/**
 * 上传文件并生成预览批次；不写题目，FormData 由调用方构造 file、bankId 与 format。
 * @param formData 含 file、bankId、format 的多部分表单
 * @returns 预览结果与行级错误
 */
export function previewImport(formData: FormData): Promise<ImportPreview> {
  return request<ImportPreview>({
    data: formData,
    method: 'POST',
    timeout: 120_000,
    url: UPLOAD_URLS.PREVIEW
  }).then(data => importPreviewSchema.parse(data));
}

/**
 * 提交已预览批次；单事务入库，重复提交幂等返回当前批次。
 * @param batchId 批次 id
 * @returns 提交后的批次视图
 */
export function commitImport(batchId: string): Promise<ImportBatchView> {
  return request<ImportBatchView>({
    method: 'POST',
    url: UPLOAD_URLS.COMMIT(batchId)
  }).then(data => importBatchViewSchema.parse(data));
}

/**
 * 回滚已提交批次：题目进入回收站并推进修订号。
 * @param batchId 批次 id
 * @param body 必填回滚原因
 * @returns 回滚后的批次视图
 */
export function rollbackImport(batchId: string, body: RollbackImportRequest): Promise<ImportBatchView> {
  return request<ImportBatchView>({
    data: rollbackImportRequestSchema.parse(body),
    method: 'POST',
    url: UPLOAD_URLS.ROLLBACK(batchId)
  }).then(data => importBatchViewSchema.parse(data));
}

/**
 * 导入批次列表，支持按题库、状态与日期范围筛选。
 * @param params 分页、题库、状态与日期范围
 * @param signal 供 TanStack Query 在翻页或改筛选时取消旧请求
 * @returns 当前页批次与分页信息
 */
export function getImportBatches(
  params: ImportBatchListQuery = {},
  signal?: AbortSignal
): Promise<PageResponse<ImportBatchView>> {
  return request<PageResponse<ImportBatchView>>({ params, signal, url: UPLOAD_URLS.LIST }).then(data =>
    importBatchPageSchema.parse(data)
  );
}

/**
 * 批次详情与行级错误分页。
 * @param batchId 批次 id
 * @param params 分页与行状态筛选
 * @param signal 供 TanStack Query 在翻页或改筛选时取消旧请求
 * @returns 批次视图与行分页
 */
export function getImportBatch(
  batchId: string,
  params: ImportBatchDetailQuery = {},
  signal?: AbortSignal
): Promise<ImportBatchDetail> {
  return request<ImportBatchDetail>({
    params,
    signal,
    url: UPLOAD_URLS.DETAIL(batchId)
  }).then(data => importBatchDetailSchema.parse(data));
}
