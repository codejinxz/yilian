import { PageError } from '@/features/admin-shared/components';
import type { AdminUser } from '@/service/api/users';
import { Button, Select, Space, Typography } from 'antd';

const ROLE_OPTIONS: Array<{ label: string; value: AdminUser['role'] }> = [
  { label: '用户', value: 'USER' },
  { label: '管理员', value: 'ADMIN' }
];

export interface AccountSectionProps {
  /** 活跃管理员计数加载失败时的错误对象。 */
  adminCountError: unknown;
  /** 是否显示管理员计数加载失败提示。 */
  adminCountFailed: boolean;
  /** 删除按钮是否禁用。 */
  deleteDisabled: boolean;
  /** 删除请求是否进行中。 */
  deletePending: boolean;
  /** 导出请求是否进行中。 */
  exportPending: boolean;
  /** 账号操作边界提示；无提示时为 null。 */
  guardHint: string | null;
  /** 打开删除原因弹窗。 */
  onDelete: () => void;
  /** 打开导出原因弹窗。 */
  onExport: () => void;
  /** 打开重置两步验证原因弹窗。 */
  onReset2fa: () => void;
  /** 打开重置密码原因弹窗。 */
  onResetPassword: () => void;
  /** 重试管理员计数查询。 */
  onRetryAdminCount: () => void;
  /** 变更角色（打开原因弹窗）。 */
  onRoleChange: (role: AdminUser['role']) => void;
  /** 打开停用或恢复原因弹窗。 */
  onStatus: () => void;
  /** 重置两步验证是否进行中。 */
  reset2faPending: boolean;
  /** 重置密码是否进行中。 */
  resetPasswordPending: boolean;
  /** 角色选择是否禁用。 */
  roleDisabled: boolean;
  /** 角色变更是否进行中。 */
  rolePending: boolean;
  /** 停用/恢复按钮是否禁用。 */
  statusDisabled: boolean;
  /** 停用/恢复请求是否进行中。 */
  statusPending: boolean;
  /** 当前用户对象。 */
  user: AdminUser;
}

/**
 * 抽屉账户区：角色选择、停用/恢复、重置密码、重置两步验证、导出与删除入口。
 * @param props 用户、守卫状态与操作回调
 */
export default function AccountSection({
  adminCountError,
  adminCountFailed,
  deleteDisabled,
  deletePending,
  exportPending,
  guardHint,
  onDelete,
  onExport,
  onReset2fa,
  onResetPassword,
  onRetryAdminCount,
  onRoleChange,
  onStatus,
  reset2faPending,
  resetPasswordPending,
  roleDisabled,
  rolePending,
  statusDisabled,
  statusPending,
  user
}: AccountSectionProps) {
  const statusActionLabel = user.enabled ? '停用账号' : '恢复账号';
  return (
    <section className="mt-24px">
      <Typography.Title
        className="mb-8px! mt-0!"
        level={5}
      >
        账户
      </Typography.Title>
      <div className="flex flex-col gap-8px">
        <div className="flex items-center justify-between gap-12px">
          <Typography.Text>角色</Typography.Text>
          <Select<AdminUser['role']>
            aria-label="用户角色"
            disabled={roleDisabled}
            loading={rolePending}
            onChange={onRoleChange}
            options={ROLE_OPTIONS}
            style={{ width: 140 }}
            value={user.role}
          />
        </div>
      </div>

      {adminCountFailed ? (
        <div className="mt-12px">
          <PageError
            error={adminCountError}
            onRetry={onRetryAdminCount}
            title="管理员数量加载失败"
          />
        </div>
      ) : null}

      <Space
        className="mt-12px flex-wrap"
        size={12}
        wrap
      >
        <Button
          autoInsertSpace={false}
          disabled={statusDisabled}
          loading={statusPending}
          onClick={onStatus}
          type="link"
        >
          {statusActionLabel}
        </Button>
        <Button
          autoInsertSpace={false}
          disabled={resetPasswordPending}
          loading={resetPasswordPending}
          onClick={onResetPassword}
          type="link"
        >
          重置密码
        </Button>
        <Button
          autoInsertSpace={false}
          disabled={reset2faPending}
          loading={reset2faPending}
          onClick={onReset2fa}
          type="link"
        >
          重置两步验证
        </Button>
        <Button
          autoInsertSpace={false}
          disabled={exportPending}
          loading={exportPending}
          onClick={onExport}
          type="link"
        >
          导出数据
        </Button>
        <Button
          autoInsertSpace={false}
          danger
          disabled={deleteDisabled}
          loading={deletePending}
          onClick={onDelete}
          type="link"
        >
          删除账号
        </Button>
      </Space>

      {guardHint ? (
        <Typography.Paragraph className="mb-0! mt-8px! font-mono text-[11px] text-tertiary">
          {guardHint}
        </Typography.Paragraph>
      ) : null}
    </section>
  );
}
