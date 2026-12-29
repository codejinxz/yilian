import { showErrorMessage, showSuccessMessage } from '@/config';
import { getErrorMessage, relativeDayLabel } from '@/features/admin-shared';
import { ReasonDialog } from '@/features/admin-shared/components';
import { useUserInfoQuery } from '@/service/api/auth';
import {
  type AdminPasswordReset,
  type AdminUser,
  type UserAttemptSummary,
  deleteAdminUser,
  exportAdminUserData,
  getRawAttempt,
  resetAdminUser2fa,
  resetAdminUserPassword,
  updateUserRole,
  updateUserStatus
} from '@/service/api/users';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Drawer, Typography } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';

import AccountSection from './account-section';
import AttemptsSection from './attempts-section';
import AuditSection from './audit-section';
import { answerToText, anyPending } from './helpers';
import { invalidateUserRelatedCaches } from './query-cache';
import RawAnswerModal, { type RawAnswerView } from './raw-answer-modal';
import TempPasswordModal from './temp-password-modal';
import { useUserGuards } from './use-user-guards';

const ROLE_REASON_OPTIONS = ['误操作纠正', '团队调整'] as const;
const STATUS_DISABLE_OPTIONS = ['违规', '用户申请', '长期未使用'] as const;
const STATUS_ENABLE_OPTIONS = ['用户申请恢复', '误操作纠正'] as const;
const RESET_PASSWORD_OPTIONS = ['用户忘记密码', '安全原因'] as const;
const RESET_2FA_OPTIONS = ['用户丢失验证器', '安全原因'] as const;
const EXPORT_OPTIONS = ['用户申请', '运维备份'] as const;
const DELETE_OPTIONS = ['用户申请', '违规'] as const;
const RAW_ATTEMPT_OPTIONS = ['评分申诉', '内容纠错'] as const;

type ReasonAction =
  | {
      description: string;
      kind: 'role';
      nextRole: AdminUser['role'];
      options: readonly string[];
      title: string;
    }
  | {
      description: string;
      kind: 'status';
      nextEnabled: boolean;
      options: readonly string[];
      title: string;
    }
  | { description: string; kind: 'resetPassword'; options: readonly string[]; title: string }
  | { description: string; kind: 'reset2fa'; options: readonly string[]; title: string }
  | { description: string; kind: 'delete'; options: readonly string[]; title: string }
  | { description: string; kind: 'export'; options: readonly string[]; title: string }
  | {
      attemptId: string;
      description: string;
      kind: 'raw';
      options: readonly string[];
      ref: string | null;
      title: string;
      zh: string;
    };

const RESET_PASSWORD_REASON: ReasonAction = {
  description:
    '将生成一次性临时口令，仅显示一次；用户下次登录用它进入并强制改密，全部会话被吊销。',
  kind: 'resetPassword',
  options: RESET_PASSWORD_OPTIONS,
  title: '重置密码'
};

const RESET_2FA_REASON: ReasonAction = {
  description:
    '清空该用户的 TOTP 注册与全部恢复码，并吊销全部会话；用户重新登录后需重新开启两步验证。适用于验证器与恢复码全部丢失的解救。',
  kind: 'reset2fa',
  options: RESET_2FA_OPTIONS,
  title: '重置两步验证'
};

const EXPORT_REASON: ReasonAction = {
  description: '导出该用户的账号与答题记录；导出动作与原因会写入审计日志。',
  kind: 'export',
  options: EXPORT_OPTIONS,
  title: '导出数据'
};

const DELETE_REASON: ReasonAction = {
  description: '软删 30 天后彻底删除，期间可恢复；答题流水与审计保留。',
  kind: 'delete',
  options: DELETE_OPTIONS,
  title: '删除账号'
};

/**
 * 账号状态文案：已删除优先于启停，禁用时带上原因。
 * @param user 用户行
 * @returns 展示用状态文案
 */
function statusText(user: AdminUser): string {
  if (user.deleted) {
    return '已删除';
  }
  if (user.enabled) {
    return '正常';
  }
  return `已禁用（${user.disabledReason ?? '未记录原因'}）`;
}

/**
 * 构造角色变更原因弹窗状态。
 * @param user 目标用户
 * @param nextRole 目标角色
 * @returns 原因弹窗描述
 */
function buildRoleReason(user: AdminUser, nextRole: AdminUser['role']): ReasonAction {
  const roleLabel = nextRole === 'ADMIN' ? '管理员' : '用户';
  return {
    description: `将 ${user.username} 改为${roleLabel}，确认？`,
    kind: 'role',
    nextRole,
    options: ROLE_REASON_OPTIONS,
    title: '变更角色'
  };
}

/**
 * 构造停用或恢复原因弹窗状态。
 * @param user 目标用户
 * @returns 原因弹窗描述
 */
function buildStatusReason(user: AdminUser): ReasonAction {
  if (user.enabled) {
    return {
      description: '停用后立即踢下线，用户会看到停用提示与申诉邮箱。',
      kind: 'status',
      nextEnabled: false,
      options: STATUS_DISABLE_OPTIONS,
      title: '停用账号'
    };
  }
  return {
    description: `恢复 ${user.username} 的登录与练习权限。`,
    kind: 'status',
    nextEnabled: true,
    options: STATUS_ENABLE_OPTIONS,
    title: '恢复账号'
  };
}

/**
 * 构造查看作答原文原因弹窗状态。
 * @param attempt 练习记录
 * @returns 原因弹窗描述
 */
function buildRawReason(attempt: UserAttemptSummary['items'][number]): ReasonAction {
  return {
    attemptId: attempt.attemptId,
    description: '答题原文默认不可见。查看会写入审计日志，请选择原因。',
    kind: 'raw',
    options: RAW_ATTEMPT_OPTIONS,
    ref: attempt.ref,
    title: '查看作答',
    zh: attempt.zh
  };
}

/** 抽屉标题：用户标识、用户名与邮箱/角色/状态摘要。 */
function UserDrawerTitle({ user }: { user: AdminUser }) {
  const roleLabel = user.role === 'ADMIN' ? '管理员' : '用户';
  return (
    <div>
      <Typography.Text className="font-mono text-[10px] tracking-[0.18em] text-tertiary">
        用户 · {user.id.toUpperCase()}
      </Typography.Text>
      <Typography.Title
        className="mb-0! mt-4px!"
        level={4}
      >
        {user.username}
      </Typography.Title>
      <Typography.Text className="font-mono text-[11px] text-tertiary">
        {user.email ?? '未绑定邮箱'} · {roleLabel} · {statusText(user)}
      </Typography.Text>
    </div>
  );
}

/** 抽屉基础资料：邮箱、最近登录、创建时间与两步验证状态。 */
function UserProfileFields({ user }: { user: AdminUser }) {
  const lastLogin = user.lastLoginAt ? relativeDayLabel(user.lastLoginAt) : '从未登录';
  const totpLabel = user.totpEnabled ? '已开启（登录需动态码）' : '未开启';
  return (
    <div className="flex flex-col gap-4px">
      <Typography.Text>邮箱：{user.email ?? '未绑定邮箱'}</Typography.Text>
      <Typography.Text>最近登录：{lastLogin}</Typography.Text>
      <Typography.Text>创建时间：{dayjs(user.createdAt).format('YYYY-MM-DD HH:mm')}</Typography.Text>
      <Typography.Text>两步验证：{totpLabel}</Typography.Text>
    </div>
  );
}

export interface UserDrawerProps {
  /** 关闭抽屉。 */
  onClose: () => void;
  /** 写操作返回更新后的用户，供抽屉与列表同步。 */
  onUserUpdated: (user: AdminUser) => void;
  /** 列表或写操作返回的用户对象；选中后独立保存，不依赖当前页列表反查。 */
  user: AdminUser;
}

/**
 * 用户详情抽屉：练习记录、30 天热力、最近练习、最近审计与账号操作。
 * 账号写操作统一经 ReasonDialog 取得必填原因并写审计；本人与最后管理员受前端守卫限制。
 * @param props 用户对象与关闭、更新回调
 */
export default function UserDrawer({ onClose, onUserUpdated, user }: UserDrawerProps) {
  const queryClient = useQueryClient();
  const { data: userInfo } = useUserInfoQuery();
  const guards = useUserGuards(user, userInfo?.userId);
  const [activeReason, setActiveReason] = useState<ReasonAction | null>(null);
  const [rawView, setRawView] = useState<RawAnswerView | null>(null);
  const [tempReset, setTempReset] = useState<AdminPasswordReset | null>(null);

  const roleMutation = useMutation({
    mutationFn: (input: { reason: string; role: AdminUser['role'] }) =>
      updateUserRole(user.id, input),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '操作失败'));
    },
    onSuccess: updated => {
      const roleLabel = updated.role === 'ADMIN' ? '管理员' : '用户';
      setActiveReason(null);
      onUserUpdated(updated);
      invalidateUserRelatedCaches(queryClient);
      showSuccessMessage(`已改为${roleLabel}`);
    }
  });

  const statusMutation = useMutation({
    mutationFn: (input: { enabled: boolean; reason: string }) => updateUserStatus(user.id, input),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '操作失败'));
    },
    onSuccess: updated => {
      setActiveReason(null);
      onUserUpdated(updated);
      invalidateUserRelatedCaches(queryClient);
      showSuccessMessage(updated.enabled ? '已恢复' : '已停用');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (reason: string) => deleteAdminUser(user.id, { reason }),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '操作失败'));
    },
    onSuccess: () => {
      setActiveReason(null);
      invalidateUserRelatedCaches(queryClient);
      showSuccessMessage('已进入 30 天冷静期，期间可恢复');
      onClose();
    }
  });

  const exportMutation = useMutation({
    mutationFn: (reason: string) => exportAdminUserData(user.id, reason),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '导出失败'));
    },
    onSuccess: data => {
      setActiveReason(null);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.download = `yilian-export-user-${user.id}-${dayjs().format('YYYY-MM-DD')}.json`;
      anchor.href = url;
      anchor.click();
      URL.revokeObjectURL(url);
      invalidateUserRelatedCaches(queryClient);
      showSuccessMessage(`已下载 ${user.id} 的数据导出包（${data.attempts.length} 条答题）`);
    }
  });

  const resetPasswordMutation = useMutation({
    mutationFn: (reason: string) => resetAdminUserPassword(user.id, { reason }),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '重置失败'));
    },
    onSuccess: view => {
      setActiveReason(null);
      setTempReset(view);
      invalidateUserRelatedCaches(queryClient);
      showSuccessMessage('已重置密码，请立即转交临时口令');
    }
  });

  const reset2faMutation = useMutation({
    mutationFn: (reason: string) => resetAdminUser2fa(user.id, { reason }),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '重置失败'));
    },
    onSuccess: () => {
      setActiveReason(null);
      invalidateUserRelatedCaches(queryClient);
      showSuccessMessage('已重置两步验证：注册与恢复码已清空，该用户全部会话已吊销');
    }
  });

  const rawMutation = useMutation({
    mutationFn: (input: {
      attemptId: string;
      reason: string;
      ref: string | null;
      zh: string;
    }) => getRawAttempt(input.attemptId, { reason: input.reason }),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '查看失败'));
    },
    onSuccess: (raw, variables) => {
      setActiveReason(null);
      setRawView({
        answerText: answerToText(raw.answer),
        ref: variables.ref,
        score: raw.grading?.score ?? null,
        zh: variables.zh
      });
      invalidateUserRelatedCaches(queryClient);
    }
  });

  const reasonBusy = anyPending([
    roleMutation.isPending,
    statusMutation.isPending,
    deleteMutation.isPending,
    exportMutation.isPending,
    resetPasswordMutation.isPending,
    reset2faMutation.isPending,
    rawMutation.isPending
  ]);

  /** 角色变化时打开原因弹窗，相同角色不触发。 */
  function handleRoleChange(nextRole: AdminUser['role']) {
    if (nextRole !== user.role) {
      setActiveReason(buildRoleReason(user, nextRole));
    }
  }

  /** 确认原因后发起对应写请求；失败保持弹窗打开以保留原因输入。 */
  function handleReasonConfirm(reason: string) {
    if (!activeReason || reasonBusy) {
      return;
    }
    switch (activeReason.kind) {
      case 'role':
        roleMutation.mutate({ reason, role: activeReason.nextRole });
        break;
      case 'status':
        statusMutation.mutate({ enabled: activeReason.nextEnabled, reason });
        break;
      case 'delete':
        deleteMutation.mutate(reason);
        break;
      case 'export':
        exportMutation.mutate(reason);
        break;
      case 'resetPassword':
        resetPasswordMutation.mutate(reason);
        break;
      case 'reset2fa':
        reset2faMutation.mutate(reason);
        break;
      case 'raw':
        rawMutation.mutate({
          attemptId: activeReason.attemptId,
          reason,
          ref: activeReason.ref,
          zh: activeReason.zh
        });
        break;
      default:
        break;
    }
  }

  /** 关闭原因弹窗；提交中不允许取消，避免状态竞争。 */
  function closeReason() {
    if (!reasonBusy) {
      setActiveReason(null);
    }
  }

  return (
    <>
      <Drawer
        onClose={onClose}
        open
        size={520}
        title={<UserDrawerTitle user={user} />}
      >
        <UserProfileFields user={user} />

        <AttemptsSection
          onViewRaw={attempt => setActiveReason(buildRawReason(attempt))}
          rawPending={rawMutation.isPending}
          userId={user.id}
        />

        <AccountSection
          adminCountError={guards.adminCountError}
          adminCountFailed={guards.adminCountFailed}
          deleteDisabled={guards.deleteDisabled || deleteMutation.isPending}
          deletePending={deleteMutation.isPending}
          exportPending={exportMutation.isPending}
          guardHint={guards.guardHint}
          onDelete={() => setActiveReason(DELETE_REASON)}
          onExport={() => setActiveReason(EXPORT_REASON)}
          onReset2fa={() => setActiveReason(RESET_2FA_REASON)}
          onResetPassword={() => setActiveReason(RESET_PASSWORD_REASON)}
          onRetryAdminCount={guards.retryAdminCount}
          onRoleChange={handleRoleChange}
          onStatus={() => setActiveReason(buildStatusReason(user))}
          reset2faPending={reset2faMutation.isPending}
          resetPasswordPending={resetPasswordMutation.isPending}
          roleDisabled={guards.roleDisabled || roleMutation.isPending}
          rolePending={roleMutation.isPending}
          statusDisabled={guards.statusDisabled || statusMutation.isPending}
          statusPending={statusMutation.isPending}
          user={user}
        />

        <AuditSection username={user.username} />
      </Drawer>

      {activeReason ? (
        <ReasonDialog
          busy={reasonBusy}
          description={activeReason.description}
          onCancel={closeReason}
          onConfirm={handleReasonConfirm}
          open
          options={activeReason.options}
          title={activeReason.title}
        />
      ) : null}

      <RawAnswerModal
        onClose={() => setRawView(null)}
        view={rawView}
      />

      <TempPasswordModal
        onClose={() => setTempReset(null)}
        reset={tempReset}
      />
    </>
  );
}
