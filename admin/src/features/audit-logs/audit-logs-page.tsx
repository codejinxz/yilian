import { queryAuditLogsOptions } from '@/service/api';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Input, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useState } from 'react';
import type { AuditLog } from '@/service/api';

import {
  AUDIT_MODULE_OPTIONS,
  type AuditLogFilters,
  DEFAULT_PAGE_SIZE,
  EMPTY_FILTERS,
  toAuditLogQuery
} from './filters';

const RESULT_LABEL = { FAILURE: '失败', SUCCESS: '成功' } as const;

const columns: ColumnsType<AuditLog> = [
  {
    dataIndex: 'createdAt',
    key: 'createdAt',
    render: (value: string) => <span className="font-mono">{dayjs(value).format('YYYY-MM-DD HH:mm:ss')}</span>,
    title: '时间',
    width: 180
  },
  { dataIndex: 'module', key: 'module', title: '模块', width: 100 },
  {
    key: 'actor',
    render: (_, record) => (
      <span>
        {record.actorName}
        {record.actorRole ? <span className="text-text-2">（{record.actorRole}）</span> : null}
      </span>
    ),
    title: '操作者'
  },
  {
    dataIndex: 'clientIp',
    key: 'clientIp',
    render: (value: string | null) => <span className="font-mono">{value ?? '—'}</span>,
    title: 'IP',
    width: 140
  },
  {
    dataIndex: 'action',
    key: 'action',
    render: (value: string) => <code>{value}</code>,
    title: '动作'
  },
  {
    key: 'target',
    render: (_, record) =>
      record.targetType ? (
        <span>
          {record.targetType}
          {record.targetId ? <span className="font-mono text-text-2"> #{record.targetId}</span> : null}
        </span>
      ) : (
        '—'
      ),
    title: '对象'
  },
  {
    dataIndex: 'reason',
    key: 'reason',
    render: (value: string | null) => value ?? '—',
    title: '原因'
  },
  {
    dataIndex: 'outcome',
    key: 'outcome',
    render: (value: AuditLog['outcome']) => (
      <Tag color={value === 'SUCCESS' ? 'success' : 'error'}>{RESULT_LABEL[value]}</Tag>
    ),
    title: '结果',
    width: 80
  },
  {
    dataIndex: 'durationMs',
    key: 'durationMs',
    render: (value: number | null) => (value === null ? '—' : `${value} ms`),
    title: '耗时',
    width: 90
  }
];

/** 操作日志只读页：关键字 / 模块 / 日期范围筛选，服务端分页。 */
export default function AuditLogsPage() {
  const [draft, setDraft] = useState<AuditLogFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<AuditLogFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(DEFAULT_PAGE_SIZE);

  const query = toAuditLogQuery(applied, page, size);
  const logsQuery = useQuery(queryAuditLogsOptions(query));

  function applyFilters() {
    setApplied(draft);
    setPage(1);
  }

  function resetFilters() {
    const next = EMPTY_FILTERS;
    setDraft(next);
    setApplied(next);
    setPage(1);
  }

  function updateDraft(key: keyof AuditLogFilters, value: string) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title className="mt-0!" level={4}>
        操作日志
      </Typography.Title>
      <Space className="flex-wrap" wrap>
        <Input
          aria-label="关键字"
          onChange={event => updateDraft('keyword', event.target.value)}
          onPressEnter={applyFilters}
          placeholder="搜索操作、对象或操作者"
          value={draft.keyword}
          allowClear
          style={{ width: 240 }}
        />
        <Select
          aria-label="模块"
          onChange={value => updateDraft('module', value ?? '')}
          options={AUDIT_MODULE_OPTIONS.map(option => ({ label: option, value: option }))}
          placeholder="全部模块"
          value={draft.module || undefined}
          allowClear
          style={{ width: 160 }}
        />
        <Input
          aria-label="开始日期"
          onChange={event => updateDraft('from', event.target.value)}
          type="date"
          value={draft.from}
        />
        <Input
          aria-label="结束日期"
          onChange={event => updateDraft('to', event.target.value)}
          type="date"
          value={draft.to}
        />
        <Button onClick={applyFilters} type="primary">
          查询
        </Button>
        <Button onClick={resetFilters}>重置</Button>
      </Space>

      {logsQuery.isError ? (
        <Alert
          action={
            <Button onClick={() => logsQuery.refetch().catch(() => undefined)} size="small" type="primary">
              重试
            </Button>
          }
          description={logsQuery.error instanceof Error ? logsQuery.error.message : '请稍后重试'}
          title="操作日志加载失败"
          showIcon
          type="error"
        />
      ) : (
        <Table<AuditLog>
          columns={columns}
          dataSource={logsQuery.data?.items ?? []}
          locale={{ emptyText: '没有匹配的记录' }}
          loading={logsQuery.isPending || logsQuery.isFetching}
          pagination={{
            current: logsQuery.data?.page ?? page,
            onChange: (nextPage, nextSize) => {
              // 切换每页条数时回到第 1 页；antd 会同时触发 onChange 与 onShowSizeChange
              if (nextSize !== undefined && nextSize !== (logsQuery.data?.size ?? size)) {
                setSize(nextSize);
                setPage(1);
                return;
              }
              setPage(nextPage);
            },
            onShowSizeChange: (_, nextSize) => {
              setSize(nextSize);
              setPage(1);
            },
            pageSize: logsQuery.data?.size ?? size,
            showSizeChanger: true,
            showTotal: total => `共 ${total} 条`,
            total: logsQuery.data?.total ?? 0
          }}
          rowKey="id"
          scroll={{ x: 960 }}
          size="middle"
        />
      )}

      <Typography.Paragraph className="mb-0! text-12px text-text-3">
        审计日志保留 1 年，时间按浏览器本地时区展示；日期筛选含结束当日，不填时默认展示最近 30 天。
      </Typography.Paragraph>
    </div>
  );
}
