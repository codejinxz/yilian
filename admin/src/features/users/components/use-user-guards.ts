import { type AdminUser, getAdminUsers } from '@/service/api/users';
import { useQuery } from '@tanstack/react-query';

interface GuardHintState {
  adminCountFailed: boolean;
  adminCountUnavailable: boolean;
  isSelf: boolean;
  lastAdmin: boolean;
}

/**
 * 解析账号操作边界提示：本人优先，其次最后管理员，再次管理员计数未知。
 * @param state 边界状态
 * @returns 展示提示或 null
 */
function resolveGuardHint(state: GuardHintState): string | null {
  if (state.isSelf) {
    return '不能修改、停用或删除自己的账号。';
  }
  if (state.lastAdmin) {
    return '这是最后一个管理员，不能降级、停用或删除。';
  }
  if (state.adminCountUnavailable) {
    return state.adminCountFailed
      ? '无法确认管理员数量，已暂时禁用降级、停用或删除。'
      : '正在确认管理员数量，暂不能降级、停用或删除。';
  }
  return null;
}

export interface UserGuards {
  /** 活跃管理员计数失败时的错误对象。 */
  adminCountError: unknown;
  /** 是否展示管理员计数失败提示。 */
  adminCountFailed: boolean;
  /** 删除账号是否禁用（不含请求进行中状态）。 */
  deleteDisabled: boolean;
  /** 账号操作边界提示。 */
  guardHint: string | null;
  /** 重试活跃管理员计数查询。 */
  retryAdminCount: () => void;
  /** 角色选择是否禁用（不含请求进行中状态）。 */
  roleDisabled: boolean;
  /** 停用/恢复是否禁用（不含请求进行中状态）。 */
  statusDisabled: boolean;
}

/**
 * 解析用户抽屉的本人、最后管理员与管理员计数未知边界。
 * @param user 目标用户
 * @param currentUserId 当前登录用户 id；未就绪时为 undefined
 * @returns 守卫状态与详情
 */
export function useUserGuards(user: AdminUser, currentUserId: string | undefined): UserGuards {
  const isSelf = currentUserId === user.id;
  const adminTarget = user.role === 'ADMIN';

  const adminCountQuery = useQuery({
    enabled: adminTarget,
    queryFn: ({ signal }) =>
      getAdminUsers({ page: 1, role: 'ADMIN', size: 1, status: 'active' }, signal),
    queryKey: ['admin', 'users', 'active-admin-count'],
    retry: false
  });

  const adminCountFailed = adminTarget && adminCountQuery.isError;
  const adminCountUnavailable =
    adminTarget &&
    (adminCountQuery.isPending || adminCountQuery.isFetching || adminCountQuery.isError);
  const lastAdmin = adminTarget && adminCountQuery.data?.total === 1;
  const adminGuardBlocked = adminTarget && (lastAdmin || adminCountUnavailable);

  return {
    adminCountError: adminCountQuery.error,
    adminCountFailed,
    deleteDisabled: isSelf || adminGuardBlocked,
    guardHint: resolveGuardHint({
      adminCountFailed,
      adminCountUnavailable,
      isSelf,
      lastAdmin
    }),
    retryAdminCount: () => {
      adminCountQuery.refetch().catch(() => undefined);
    },
    roleDisabled: isSelf || adminGuardBlocked,
    statusDisabled: isSelf || (user.enabled && adminGuardBlocked)
  };
}
