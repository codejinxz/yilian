import { formatDateTime, relativeDayLabel } from '@/features/admin-shared';
import type { PageResponse } from '@/service/api/common';
import type { AdminUser } from '@/service/api/users';
import { Button, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';

/**
 * 解析账号状态标签文案与颜色。
 * @param record 用户行
 * @returns 标签文案与 AntD 颜色
 */
function userStatusTag(record: AdminUser): {
  color: 'default' | 'success' | 'warning';
  label: string;
} {
  if (record.deleted) {
    return { color: 'default', label: '已删除' };
  }
  if (record.enabled) {
    return { color: 'success', label: '正常' };
  }
  return { color: 'warning', label: '已禁用' };
}

/**
 * 构造用户列表列定义：展示账号字段、状态与进入抽屉的查看入口。
 * @param onSelectUser 查看某个用户
 * @returns 表格列
 */
function buildColumns(onSelectUser: (user: AdminUser) => void): ColumnsType<AdminUser> {
  return [
    {
      key: 'username',
      render: (_, record) => (
        <span className="inline-flex items-center gap-8px">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 flex-none items-center justify-center rounded-full font-sans text-[11px] text-secondary"
            style={{ border: '1px solid var(--color-border, #e5e0d5)' }}
          >
            {record.username.slice(0, 1) || '用'}
          </span>
          <Typography.Text strong>{record.username}</Typography.Text>
        </span>
      ),
      title: '用户名'
    },
    {
      dataIndex: 'email',
      key: 'email',
      render: (email: string | null) => email ?? '未绑定邮箱',
      title: '邮箱'
    },
    {
      dataIndex: 'role',
      key: 'role',
      render: (role: AdminUser['role']) => (
        <Tag color={role === 'ADMIN' ? 'volcano' : 'default'}>
          {role === 'ADMIN' ? '管理员' : '用户'}
        </Tag>
      ),
      title: '角色',
      width: 80
    },
    {
      key: 'status',
      render: (_, record) => {
        const status = userStatusTag(record);
        return <Tag color={status.color}>{status.label}</Tag>;
      },
      title: '状态',
      width: 90
    },
    {
      dataIndex: 'totpEnabled',
      key: 'totpEnabled',
      render: (enabled: boolean) => (
        <span className="font-mono text-[11px]">{enabled ? '已开启' : '—'}</span>
      ),
      title: '2FA',
      width: 80
    },
    {
      dataIndex: 'lastLoginAt',
      key: 'lastLoginAt',
      render: (value: string | null) => (
        <span className="font-mono text-[11px]">{value ? relativeDayLabel(value) : '从未登录'}</span>
      ),
      title: '最近登录',
      width: 110
    },
    {
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => <span className="font-mono text-[11px]">{formatDateTime(value)}</span>,
      title: '创建时间',
      width: 170
    },
    {
      dataIndex: 'attemptsCount',
      key: 'attemptsCount',
      render: (value: number | undefined) => (
        <span className="font-mono text-[11px]">{value ?? '—'}</span>
      ),
      title: '答题数',
      width: 80
    },
    {
      key: 'actions',
      render: (_, record) => (
        <Button
          autoInsertSpace={false}
          onClick={event => {
            event.stopPropagation();
            onSelectUser(record);
          }}
          size="small"
          type="link"
        >
          查看
        </Button>
      ),
      title: '操作',
      width: 80
    }
  ];
}

export interface UsersTableProps {
  /** 当前页用户与分页信息；首次加载前为空。 */
  data: PageResponse<AdminUser> | undefined;
  /** 是否正在加载或刷新。 */
  loading: boolean;
  /** 切换页码。 */
  onPageChange: (page: number) => void;
  /** 点击行或查看按钮打开抽屉。 */
  onSelectUser: (user: AdminUser) => void;
  /** 切换页大小；调用方应回到第 1 页。 */
  onSizeChange: (size: number) => void;
  /** 请求使用的页码（响应未回前用于分页器回显）。 */
  page: number;
  /** 请求使用的页大小。 */
  size: number;
}

/**
 * 用户列表表格：服务端分页与筛选结果展示，空结果由表格空态承接。
 * @param props 列表数据、分页与选中用户回调
 */
export default function UsersTable({
  data,
  loading,
  onPageChange,
  onSelectUser,
  onSizeChange,
  page,
  size
}: UsersTableProps) {
  const columns = buildColumns(onSelectUser);
  return (
    <Table<AdminUser>
      columns={columns}
      dataSource={data?.items ?? []}
      loading={loading}
      locale={{ emptyText: '没有匹配的用户' }}
      onRow={record => ({ onClick: () => onSelectUser(record) })}
      pagination={{
        current: data?.page ?? page,
        onChange: (nextPage, nextSize) => {
          if (nextSize !== undefined && nextSize !== (data?.size ?? size)) {
            onSizeChange(nextSize);
            return;
          }
          onPageChange(nextPage);
        },
        onShowSizeChange: (_, nextSize) => onSizeChange(nextSize),
        pageSize: data?.size ?? size,
        pageSizeOptions: [10, 20, 50],
        showSizeChanger: true,
        showTotal: total => `共 ${total} 条`,
        total: data?.total ?? 0
      }}
      rowKey="id"
      scroll={{ x: 1120 }}
      size="middle"
    />
  );
}
