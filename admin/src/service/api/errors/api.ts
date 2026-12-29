import type { PageResponse } from '@/service/api/common';
import { request } from '@/service/request';

import {
  type ErrorLog,
  type ErrorLogDetail,
  type ErrorLogQuery,
  errorLogDetailSchema,
  errorLogPageSchema
} from './schema';
import { ERROR_LOG_URLS } from './urls';

/**
 * 异常日志列表；列表不含堆栈。
 * @param params 分页、时间、模块与关键字筛选
 * @param signal 供 TanStack Query 在翻页或改筛选时取消旧请求
 * @returns 当前页异常日志与分页信息
 */
export function getErrorLogs(
  params: ErrorLogQuery = {},
  signal?: AbortSignal
): Promise<PageResponse<ErrorLog>> {
  return request<PageResponse<ErrorLog>>({ params, signal, url: ERROR_LOG_URLS.LIST }).then(data =>
    errorLogPageSchema.parse(data)
  );
}

/**
 * 异常日志详情；只有详情返回堆栈。
 * @param id 异常日志 id
 * @param signal 供 TanStack Query 在切换条目时取消旧请求
 * @returns 含堆栈的异常详情
 */
export function getErrorLogDetail(id: string, signal?: AbortSignal): Promise<ErrorLogDetail> {
  return request<ErrorLogDetail>({ signal, url: ERROR_LOG_URLS.DETAIL(id) }).then(data =>
    errorLogDetailSchema.parse(data)
  );
}
