import { PageError } from '@/features/admin-shared/components';
import { type AdminUser, type AdminUserQuery, getAdminUsers } from '@/service/api/users';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Select, Space, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';

import InviteSection from './components/invite-section';
import UserDrawer from './components/user-drawer';
import UsersTable from './components/users-table';

type RoleFilter = 'ADMIN' | 'all' | 'USER';
type StatusFilter = 'active' | 'all' | 'deleted' | 'disabled';

interface UserFilters {
  keyword: string;
  role: RoleFilter;
  status: StatusFilter;
}

const EMPTY_FILTERS: UserFilters = { keyword: '', role: 'all', status: 'all' };

const ROLE_FILTER_OPTIONS: Array<{ label: string; value: RoleFilter }> = [
  { label: '全部角色', value: 'all' },
  { label: '用户', value: 'USER' },
  { label: '管理员', value: 'ADMIN' }
];

const STATUS_FILTER_OPTIONS: Array<{ label: string; value: StatusFilter }> = [
  { label: '全部状态', value: 'all' },
  { label: '正常', value: 'active' },
  { label: '已禁用', value: 'disabled' },
  { label: '已删除', value: 'deleted' }
];

/**
 * 把页面筛选与分页折叠成列表查询参数：空值不传参，关键字去除首尾空白。
 * @param filters 已应用的筛选条件
 * @param page 当前页
 * @param size 每页条数
 * @returns 用户列表查询参数
 */
function buildQuery(filters: UserFilters, page: number, size: number): AdminUserQuery {
  const keyword = filters.keyword.trim();
  return {
    ...(keyword === '' ? {} : { keyword }),
    page,
    ...(filters.role === 'all' ? {} : { role: filters.role }),
    size,
    ...(filters.status === 'all' ? {} : { status: filters.status })
  };
}

/**
 * 用户管理页：顶部邀请码区、用户筛选分页列表与用户详情抽屉。
 */
export default function UsersPage() {
  const [draft, setDraft] = useState<UserFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<UserFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const selectedUserRef = useRef<AdminUser | null>(selectedUser);
  selectedUserRef.current = selectedUser;

  const query = buildQuery(applied, page, size);
  const usersQuery = useQuery({
    queryFn: ({ signal }) => getAdminUsers(query, signal),
    queryKey: ['admin', 'users', 'list', query],
    retry: false
  });

  // 列表刷新后若仍包含已选用户则同步最新字段；已不在当前页时保留原选中对象
  useEffect(() => {
    const current = selectedUserRef.current;
    const items = usersQuery.data?.items;
    if (!current || !items) {
      return;
    }
    const fresh = items.find(user => user.id === current.id);
    if (fresh) {
      setSelectedUser(previous => (previous && previous.id === fresh.id ? fresh : previous));
    }
  }, [usersQuery.data]);

  /** 应用草稿筛选并回到第 1 页。 */
  function applyFilters() {
    setApplied({
      keyword: draft.keyword.trim(),
      role: draft.role,
      status: draft.status
    });
    setPage(1);
  }

  /** 清空筛选并回到未筛选的第 1 页。 */
  function resetFilters() {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
  }

  /** 更新草稿筛选字段。 */
  function updateDraft<Key extends keyof UserFilters>(key: Key, value: UserFilters[Key]) {
    setDraft(previous => ({ ...previous, [key]: value }));
  }

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title
        className="mb-0! mt-0!"
        level={4}
      >
        用户
      </Typography.Title>

      <InviteSection />

      <Space
        className="flex-wrap"
        wrap
      >
        <Input
          allowClear
          aria-label="搜索用户名或邮箱"
          onChange={event => updateDraft('keyword', event.target.value)}
          onPressEnter={applyFilters}
          placeholder="搜索用户名或邮箱"
          style={{ width: 240 }}
          value={draft.keyword}
        />
        <Select<RoleFilter>
          aria-label="角色筛选"
          onChange={value => updateDraft('role', value)}
          options={ROLE_FILTER_OPTIONS}
          style={{ width: 140 }}
          value={draft.role}
        />
        <Select<StatusFilter>
          aria-label="状态筛选"
          onChange={value => updateDraft('status', value)}
          options={STATUS_FILTER_OPTIONS}
          style={{ width: 140 }}
          value={draft.status}
        />
        <Button
          autoInsertSpace={false}
          onClick={applyFilters}
          type="primary"
        >
          查询
        </Button>
        <Button
          autoInsertSpace={false}
          onClick={resetFilters}
        >
          重置
        </Button>
      </Space>

      {usersQuery.isError ? (
        <PageError
          error={usersQuery.error}
          onRetry={() => usersQuery.refetch().catch(() => undefined)}
          title="用户列表加载失败"
        />
      ) : (
        <UsersTable
          data={usersQuery.data}
          loading={usersQuery.isPending || usersQuery.isFetching}
          onPageChange={setPage}
          onSelectUser={setSelectedUser}
          onSizeChange={nextSize => {
            setSize(nextSize);
            setPage(1);
          }}
          page={page}
          size={size}
        />
      )}

      <Typography.Paragraph className="mb-0! font-mono text-[11px] text-tertiary">
        管理员能看到练习记录与答题原文，但看不到密码；导出、删除、禁用都会记进操作日志。
      </Typography.Paragraph>

      {selectedUser ? (
        <UserDrawer
          key={selectedUser.id}
          onClose={() => setSelectedUser(null)}
          onUserUpdated={updated =>
            setSelectedUser(previous => (previous && previous.id === updated.id ? updated : previous))
          }
          user={selectedUser}
        />
      ) : null}
    </div>
  );
}
