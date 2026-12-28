import { request } from '@/service/request';

import { type AuditLog, type AuditLogQuery, type PageResponse, auditLogSchema, pageResponseSchema } from './schema';
import { AUDIT_LOG_URLS } from './urls';

const auditLogPageSchema = pageResponseSchema(auditLogSchema);

/**
 * 操作日志只读检索；响应里的可空字段按契约原样返回。
 * @param params 分页与筛选条件；空值不出现在查询串里
 * @param signal 供 TanStack Query 在翻页或改筛选时取消旧请求
 * @returns 当前页记录与分页信息
 */
export function fetchAuditLogs(params: AuditLogQuery, signal?: AbortSignal): Promise<PageResponse<AuditLog>> {
  return request<PageResponse<AuditLog>>({ params, signal, url: AUDIT_LOG_URLS.LIST }).then(data =>
    auditLogPageSchema.parse(data)
  );
}
