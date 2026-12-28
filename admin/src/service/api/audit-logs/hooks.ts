import { queryOptions } from '@tanstack/react-query';

import { fetchAuditLogs } from './api';

/** 查询键带上完整筛选条件：任一条件变化都是一次新的检索。 */
export const AUDIT_LOG_QUERY_KEY = ['audit-logs'] as const;

/**
 * 操作日志检索的查询选项：查询键包含完整筛选条件，失败不自动重试，短时间内复用缓存。
 * @param params 分页与筛选参数
 * @returns 供 useQuery 使用的查询选项
 */
export function queryAuditLogsOptions(params: Parameters<typeof fetchAuditLogs>[0]) {
  return queryOptions({
    queryFn: ({ signal }) => fetchAuditLogs(params, signal),
    queryKey: [...AUDIT_LOG_QUERY_KEY, params],
    retry: false,
    // 审计表只增不改，已看过的页在短时间内不会变化
    staleTime: 30_000
  });
}
