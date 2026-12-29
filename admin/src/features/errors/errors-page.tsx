import { useQuery } from '@tanstack/react-query';
import { Button, Drawer, Input, Select, Space, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';

import { PageError } from '@/features/admin-shared/components/page-error';
import {
  MODULE_OPTIONS,
  TIME_RANGE_OPTIONS,
  type TimeRangeValue,
  formatDateTime,
  relativeTimeLabel,
  timeRangeParams
} from '@/features/admin-shared/format';
import {
  type ErrorLog,
  type ErrorLogDetail,
  type ErrorLogQuery,
  getErrorLogDetail,
  getErrorLogs
} from '@/service/api';

type ModuleFilter = 'all' | (typeof MODULE_OPTIONS)[number];

interface ErrorLogFilters {
  keyword: string;
  module: ModuleFilter;
  range: TimeRangeValue;
}

const EMPTY_FILTERS: ErrorLogFilters = { keyword: '', module: 'all', range: 'all' };
const DEFAULT_PAGE_SIZE = 10;

/**
 * 构造异常日志列表列定义。
 * @param onView 查看详情回调
 * @returns Ant Design 表格列
 */
function createColumns(onView: (id: string) => void): ColumnsType<ErrorLog> {
  return [
    {
      key: 'exception',
      render: (_, record) => (
        <div className="flex flex-col gap-2px">
          <Typography.Text strong>{record.exceptionClass}</Typography.Text>
          <span className="font-mono text-12px text-secondary">{record.message ?? '—'}</span>
        </div>
      ),
      title: '异常'
    },
    {
      dataIndex: 'module',
      key: 'module',
      render: (value: string) => <Tag>{value}</Tag>,
      title: '模块',
      width: 100
    },
    {
      key: 'context',
      render: (_, record) => (
        <div className="flex flex-col gap-2px font-mono text-12px">
          <span>{record.clientIp ?? '—'}</span>
          <span className="text-secondary">
            {record.traceId} · {record.operator ?? '—'}
          </span>
        </div>
      ),
      title: 'IP / traceId / 操作者'
    },
    {
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => (
        <span title={formatDateTime(value)}>{relativeTimeLabel(value)}</span>
      ),
      title: '时间',
      width: 150
    },
    {
      key: 'actions',
      render: (_, record) => (
        <Button
          onClick={() => onView(record.id)}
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

/**
 * 异常详情抽屉内容：加载态、独立错误态与明细/堆栈。
 */
function DetailBody({
  detail,
  error,
  isError,
  isPending,
  onRetry
}: {
  detail: ErrorLogDetail | undefined;
  error: unknown;
  isError: boolean;
  isPending: boolean;
  onRetry: () => void;
}) {
  if (isPending) {
    return (
      <div className="flex flex-col items-center gap-8px py-24px">
        <Spin size="small" />
        <Typography.Text className="text-secondary">正在载入堆栈…</Typography.Text>
      </div>
    );
  }
  if (isError) {
    return (
      <PageError
        error={error}
        onRetry={onRetry}
        title="异常详情加载失败"
      />
    );
  }
  if (!detail) {
    return null;
  }
  return (
    <div className="flex flex-col gap-12px">
      <Typography.Text className="font-mono text-12px text-secondary">
        traceId：{detail.traceId}
      </Typography.Text>
      <Typography.Text>异常类：{detail.exceptionClass}</Typography.Text>
      <Typography.Text className="font-mono text-12px text-secondary">
        {detail.module} · {detail.operator ?? '—'} · {detail.clientIp ?? '—'} ·{' '}
        {relativeTimeLabel(detail.createdAt)}
      </Typography.Text>
      <Typography.Title level={5}>消息</Typography.Title>
      <Typography.Paragraph>{detail.message ?? '—'}</Typography.Paragraph>
      <Typography.Title level={5}>堆栈</Typography.Title>
      <pre
        className="m-0 max-h-320px overflow-auto whitespace-pre-wrap break-words border border-border bg-container p-12px font-mono text-11px text-secondary"
        style={{ lineHeight: 1.7 }}
      >
        {detail.stackTrace ?? '—'}
      </pre>
    </div>
  );
}

/**
 * 异常日志页：关键字/模块/时间筛选、分页列表与堆栈抽屉。
 * 「全部时间」显式给出 30 天窗口，与异常日志保留期及后端缺省兜底一致；
 * 堆栈只在详情抽屉出现，详情失败不影响列表。
 */
export default function ErrorsPage() {
  const [draft, setDraft] = useState<ErrorLogFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<ErrorLogFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(DEFAULT_PAGE_SIZE);
  const [detailId, setDetailId] = useState<string | null>(null);

  const keyword = applied.keyword.trim();
  const queryParams: ErrorLogQuery = {
    ...timeRangeParams(applied.range, 30),
    ...(keyword === '' ? {} : { keyword }),
    ...(applied.module === 'all' ? {} : { module: applied.module }),
    page,
    size
  };

  const logsQuery = useQuery({
    queryFn: ({ signal }) => getErrorLogs(queryParams, signal),
    queryKey: ['admin', 'error-logs', queryParams],
    retry: false
  });

  const detailQuery = useQuery({
    enabled: detailId !== null,
    queryFn: ({ signal }) => getErrorLogDetail(detailId ?? '', signal),
    queryKey: ['admin', 'error-log-detail', detailId],
    retry: false
  });

  function applyFilters() {
    setApplied({ ...draft });
    setPage(1);
  }

  function updateDraft<K extends keyof ErrorLogFilters>(key: K, value: ErrorLogFilters[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  const columns = createColumns(id => setDetailId(id));
  const detail = detailQuery.data;

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title className="mt-0!" level={4}>
        异常
      </Typography.Title>

      <Space
        className="flex-wrap"
        wrap
      >
        <Input
          allowClear
          aria-label="关键字"
          onChange={event => updateDraft('keyword', event.target.value)}
          onPressEnter={applyFilters}
          placeholder="搜索异常类、消息或 traceId"
          style={{ width: 260 }}
          value={draft.keyword}
        />
        <Select
          aria-label="模块筛选"
          onChange={value => updateDraft('module', value as ModuleFilter)}
          options={[
            { label: '全部模块', value: 'all' },
            ...MODULE_OPTIONS.map(module => ({ label: module, value: module }))
          ]}
          style={{ width: 150 }}
          value={draft.module}
        />
        <Select
          aria-label="时间范围"
          onChange={value => updateDraft('range', value as TimeRangeValue)}
          options={TIME_RANGE_OPTIONS.map(option => ({ label: option.label, value: option.value }))}
          style={{ width: 140 }}
          value={draft.range}
        />
        <Button
          onClick={applyFilters}
          type="primary"
        >
          查询
        </Button>
      </Space>

      {logsQuery.isError ? (
        <PageError
          error={logsQuery.error}
          onRetry={() => logsQuery.refetch().catch(() => undefined)}
          title="异常日志加载失败"
        />
      ) : (
        <Table<ErrorLog>
          columns={columns}
          dataSource={logsQuery.data?.items ?? []}
          loading={logsQuery.isPending || logsQuery.isFetching}
          locale={{ emptyText: '没有匹配的异常。' }}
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

      <Drawer
        destroyOnHidden
        onClose={() => setDetailId(null)}
        open={detailId !== null}
        size={520}
        title={detail ? detail.exceptionClass : '异常详情'}
      >
        <DetailBody
          detail={detail}
          error={detailQuery.error}
          isError={detailQuery.isError}
          isPending={detailQuery.isPending}
          onRetry={() => detailQuery.refetch().catch(() => undefined)}
        />
      </Drawer>

      <Typography.Paragraph className="mb-0! text-12px text-tertiary">
        异常日志默认保留 30 天；堆栈只进后台。
      </Typography.Paragraph>
    </div>
  );
}
