import type { PageResponse } from '@/service/api/common';
import { request } from '@/service/request';

import {
  type OpsRateLimits,
  type OpsRevokeSessionRequest,
  type OpsSession,
  type OpsSessionQuery,
  opsRateLimitsSchema,
  opsRevokeSessionRequestSchema,
  opsSessionPageSchema
} from './schema';
import { OPS_URLS } from './urls';

/**
 * 运维页会话分页：refresh 会话只读投影，sessionId 为行主键、凭据只出摘要。
 * @param params 分页参数
 * @param signal 供 TanStack Query 在翻页时取消旧请求
 * @returns 当前页会话与分页信息
 */
export function getOpsSessions(
  params: OpsSessionQuery = {},
  signal?: AbortSignal
): Promise<PageResponse<OpsSession>> {
  return request<PageResponse<OpsSession>>({ params, signal, url: OPS_URLS.SESSIONS }).then(data =>
    opsSessionPageSchema.parse(data)
  );
}

/**
 * 手动吊销单个 refresh 会话；服务端审计先行落库。
 * @param sessionId 会话行主键
 * @param body 吊销原因，随审计落库
 * @throws ApiError 会话不存在、未授权或网络失败
 */
export async function revokeOpsSession(sessionId: string, body: OpsRevokeSessionRequest): Promise<void> {
  await request<unknown>({
    data: opsRevokeSessionRequestSchema.parse(body),
    method: 'DELETE',
    url: OPS_URLS.SESSION_REVOKE(sessionId)
  });
}

/**
 * 运维页限流计数投影：Redis 不可用时返回降级标记与提示，主链路不阻塞。
 * @param signal 供 TanStack Query 取消旧请求
 * @returns 限流投影视图
 */
export function getOpsRateLimits(signal?: AbortSignal): Promise<OpsRateLimits> {
  return request<OpsRateLimits>({ signal, url: OPS_URLS.RATE_LIMITS }).then(data =>
    opsRateLimitsSchema.parse(data)
  );
}
