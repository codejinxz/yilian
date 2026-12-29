import type { QueryClient } from '@tanstack/react-query';

import { AUDIT_LOG_QUERY_KEY } from '@/service/api/audit-logs';

/** 用户域查询键前缀：列表、抽屉练习与管理员计数都挂在其下。 */
export const USERS_QUERY_PREFIX = ['admin', 'users'] as const;

/** 邀请码列表查询键。 */
export const INVITES_QUERY_KEY = ['admin', 'invites'] as const;

/** 概览页可能采用的查询键前缀，写操作后统一失效。 */
const OVERVIEW_QUERY_KEYS = [['admin', 'overview'], ['overview']] as const;

/** 审计页与其他管理查询可能采用的查询键前缀。 */
const AUDIT_QUERY_KEYS = [AUDIT_LOG_QUERY_KEY, ['admin', 'audit-logs']] as const;

/**
 * 账号写操作成功后失效用户、概览与审计缓存。
 * @param queryClient TanStack Query 客户端
 */
export function invalidateUserRelatedCaches(queryClient: QueryClient): void {
  queryClient.invalidateQueries({ queryKey: USERS_QUERY_PREFIX }).catch(() => undefined);
  for (const queryKey of OVERVIEW_QUERY_KEYS) {
    queryClient.invalidateQueries({ queryKey }).catch(() => undefined);
  }
  for (const queryKey of AUDIT_QUERY_KEYS) {
    queryClient.invalidateQueries({ queryKey }).catch(() => undefined);
  }
}

/**
 * 生成邀请码后失效邀请码列表与审计缓存。
 * @param queryClient TanStack Query 客户端
 */
export function invalidateInviteCaches(queryClient: QueryClient): void {
  queryClient.invalidateQueries({ queryKey: INVITES_QUERY_KEY }).catch(() => undefined);
  for (const queryKey of AUDIT_QUERY_KEYS) {
    queryClient.invalidateQueries({ queryKey }).catch(() => undefined);
  }
}
