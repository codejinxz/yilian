import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Input, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';

import { showErrorMessage, showSuccessMessage } from '@/config';
import {
  CONTENT_STATUS_LABELS,
  LEVELS,
  getErrorMessage,
  levelLabel,
  statusTagColor
} from '@/features/admin-shared';
import { PageError, ReasonDialog } from '@/features/admin-shared/components';
import {
  type AdminSentence,
  type AdminSentenceListQuery,
  type BankView,
  bulkMoveSentences,
  bulkUpdateSentenceStatus,
  getAdminBanks,
  getAdminSentences,
  updateSentenceStatus
} from '@/service/api';

import { SentenceEditModal } from './components/sentence-edit-modal';

type ReasonRequest = {
  description: string;
  onConfirm: (reason: string) => void;
  options: readonly string[];
  title: string;
};

type StatusFilter = '' | AdminSentence['status'];

type SentenceFilters = {
  bankId: string;
  keyword: string;
  level: string;
  status: StatusFilter;
};

const EMPTY_FILTERS: SentenceFilters = { bankId: '', keyword: '', level: '', status: '' };

const BULK_STATUS_COPY: Record<
  'DISABLED' | 'PUBLISHED' | 'RECYCLED',
  { description: (count: number) => string; options: readonly string[]; title: string }
> = {
  DISABLED: {
    description: count => `将把 ${count} 句停用；停用后不再出题，可再启用。`,
    options: ['内容有误', '重复'],
    title: '批量停用题目'
  },
  PUBLISHED: {
    description: count => `将把 ${count} 句恢复为正常出题。`,
    options: ['内容已修正', '误操作恢复'],
    title: '批量启用题目'
  },
  RECYCLED: {
    description: count => `将把 ${count} 句移入回收站，可恢复。`,
    options: ['内容有误', '重复'],
    title: '批量删除题目'
  }
};

/**
 * 内容写操作成功后失效相关查询：题目/题库/导入/概览/审计缓存一起刷新。
 * @param queryClient TanStack Query 客户端
 * @returns 所有失效请求完成的 Promise
 */
function invalidateContentQueries(queryClient: QueryClient): Promise<unknown> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin', 'sentences'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'banks'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'uploads'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] }),
    queryClient.invalidateQueries({ queryKey: ['overview'] }),
    queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] })
  ]);
}

/**
 * 把筛选输入态整理成接口参数：空值不传，交给后端按缺省口径处理。
 * @param filters 筛选输入态
 * @param page 页码
 * @param size 每页条数
 * @returns 去掉空筛选项的查询参数
 */
function buildSentenceQuery(filters: SentenceFilters, page: number, size: number): AdminSentenceListQuery {
  const query: AdminSentenceListQuery = { page, size };
  const keyword = filters.keyword.trim();
  if (keyword !== '') {
    query.keyword = keyword;
  }
  if (filters.bankId !== '') {
    query.bankId = filters.bankId;
  }
  if (filters.level !== '') {
    query.level = filters.level;
  }
  if (filters.status !== '') {
    query.status = filters.status;
  }
  return query;
}

interface SentenceFilterBarProps {
  banks: BankView[];
  draft: SentenceFilters;
  onApply: () => void;
  onChange: <K extends keyof SentenceFilters>(key: K, value: SentenceFilters[K]) => void;
  onReset: () => void;
}

/**
 * 题目筛选栏：关键字、题库、难度与状态输入，提交后由页面应用筛选。
 * @param props 当前筛选与变更回调
 */
function SentenceFilterBar({ banks, draft, onApply, onChange, onReset }: SentenceFilterBarProps) {
  return (
    <Space className="flex-wrap" wrap>
      <Input
        allowClear
        aria-label="搜索中文或译文"
        onChange={event => onChange('keyword', event.target.value)}
        onPressEnter={onApply}
        placeholder="搜索中文或译文"
        style={{ width: 240 }}
        value={draft.keyword}
      />
      <Select
        allowClear
        aria-label="题库筛选"
        onChange={value => onChange('bankId', value ?? '')}
        options={banks.map(bank => ({ label: bank.name, value: bank.id }))}
        placeholder="全部题库"
        style={{ width: 180 }}
        value={draft.bankId === '' ? undefined : draft.bankId}
      />
      <Select
        allowClear
        aria-label="难度筛选"
        onChange={value => onChange('level', value ?? '')}
        options={LEVELS.map(level => ({ label: level.label, value: level.id }))}
        placeholder="全部难度"
        style={{ width: 140 }}
        value={draft.level === '' ? undefined : draft.level}
      />
      <Select
        allowClear
        aria-label="状态筛选"
        onChange={value => onChange('status', (value ?? '') as StatusFilter)}
        options={[
          { label: CONTENT_STATUS_LABELS.PUBLISHED, value: 'PUBLISHED' },
          { label: CONTENT_STATUS_LABELS.DISABLED, value: 'DISABLED' },
          { label: CONTENT_STATUS_LABELS.RECYCLED, value: 'RECYCLED' }
        ]}
        placeholder="全部状态"
        style={{ width: 140 }}
        value={draft.status === '' ? undefined : draft.status}
      />
      <Button onClick={onApply} type="primary">
        查询
      </Button>
      <Button onClick={onReset}>重置</Button>
    </Space>
  );
}

interface BulkActionBarProps {
  banks: BankView[];
  count: number;
  movePending: boolean;
  onMove: (bankId: string) => void;
  onStatus: (status: 'DISABLED' | 'PUBLISHED' | 'RECYCLED') => void;
  statusPending: boolean;
}

/**
 * 批量操作栏：对已选题目执行停用、启用、移动与删除。
 * @param props 已选数量、题库选项与操作回调
 */
function BulkActionBar({
  banks,
  count,
  movePending,
  onMove,
  onStatus,
  statusPending
}: BulkActionBarProps) {
  return (
    <Space className="flex-wrap" wrap>
      <Typography.Text type="secondary">已选 {count} 句</Typography.Text>
      <Button
        disabled={statusPending}
        onClick={() => onStatus('DISABLED')}
        size="small"
        type="link"
      >
        停用
      </Button>
      <Button
        disabled={statusPending}
        onClick={() => onStatus('PUBLISHED')}
        size="small"
        type="link"
      >
        启用
      </Button>
      <Select
        aria-label="批量移动到"
        disabled={movePending}
        onChange={value => {
          if (value) {
            onMove(value);
          }
        }}
        options={banks.map(bank => ({ label: bank.name, value: bank.id }))}
        placeholder="移动到…"
        style={{ width: 160 }}
        value={undefined}
      />
      <Button
        disabled={statusPending}
        onClick={() => onStatus('RECYCLED')}
        size="small"
        type="link"
      >
        删除
      </Button>
    </Space>
  );
}

interface SentenceReasonDialogProps {
  onClose: () => void;
  request: ReasonRequest | null;
}

/**
 * 题目页原因弹窗：确认后先关闭弹窗，再执行调用方登记的操作。
 * @param props 当前请求与关闭回调
 */
function SentenceReasonDialog({ onClose, request }: SentenceReasonDialogProps) {
  if (!request) {
    return null;
  }
  return (
    <ReasonDialog
      description={request.description}
      onCancel={onClose}
      onConfirm={reason => {
        const active = request;
        onClose();
        active.onConfirm(reason);
      }}
      open
      options={request.options}
      title={request.title}
    />
  );
}

/**
 * 题目页：跨题库筛选分页、批量状态流转与移动、回收站恢复与行内编辑。
 * 参考译文与语块只读，结构编辑不在本页提供。
 */
export default function SentencesPage() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<SentenceFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<SentenceFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<AdminSentence | null>(null);
  const [reasonRequest, setReasonRequest] = useState<ReasonRequest | null>(null);

  const banksQuery = useQuery({
    queryFn: ({ signal }) => getAdminBanks({ page: 1, size: 100 }, signal),
    queryKey: ['admin', 'banks', 'options'],
    retry: false
  });

  const queryParams = buildSentenceQuery(applied, page, size);
  const sentencesQuery = useQuery({
    queryFn: ({ signal }) => getAdminSentences(queryParams, signal),
    queryKey: ['admin', 'sentences', 'list', queryParams],
    retry: false
  });

  const bulkStatusMutation = useMutation({
    mutationFn: (input: { ids: string[]; reason: string; status: AdminSentence['status'] }) =>
      bulkUpdateSentenceStatus(input),
    onError: error => showErrorMessage(getErrorMessage(error, '操作失败')),
    onSuccess: result => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      setSelectedIds([]);
      showSuccessMessage(`已处理 ${result.updated} 句`);
    }
  });

  const bulkMoveMutation = useMutation({
    mutationFn: (input: { bankId: string; ids: string[]; reason: string }) => bulkMoveSentences(input),
    onError: error => showErrorMessage(getErrorMessage(error, '操作失败')),
    onSuccess: result => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      setSelectedIds([]);
      showSuccessMessage(`已移动 ${result.moved} 句`);
    }
  });

  const restoreMutation = useMutation({
    mutationFn: (input: { id: string; reason: string }) =>
      updateSentenceStatus(input.id, { reason: input.reason, status: 'PUBLISHED' }),
    onError: error => showErrorMessage(getErrorMessage(error, '操作失败')),
    onSuccess: () => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      showSuccessMessage('已恢复');
    }
  });

  const banks = banksQuery.data?.items ?? [];
  const bankOptions = banks.map(bank => ({ id: bank.id, name: bank.name }));
  const bankNameMap = new Map(banks.map(bank => [bank.id, bank.name]));
  const bankName = (id: string) => bankNameMap.get(id) ?? id;
  const rows = sentencesQuery.data?.items ?? [];

  /** 应用筛选后回到第 1 页，并清空跨页保留的选中项。 */
  function applyFilters() {
    setApplied(draft);
    setPage(1);
    setSelectedIds([]);
  }

  /** 重置筛选输入与已应用条件，同时回到第 1 页并清空选中。 */
  function resetFilters() {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
    setSelectedIds([]);
  }

  function updateDraft<K extends keyof SentenceFilters>(key: K, value: SentenceFilters[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function handleTableChange(nextPage: number, nextSize: number) {
    const currentSize = sentencesQuery.data?.size ?? size;
    if (nextSize !== undefined && nextSize !== currentSize) {
      setSize(nextSize);
      setPage(1);
      return;
    }
    setPage(nextPage);
  }

  function handleShowSizeChange(_current: number, nextSize: number) {
    setSize(nextSize);
    setPage(1);
  }

  /** 批量状态操作先弹原因框，确认后再发出请求。 */
  function openBulkStatus(status: 'DISABLED' | 'PUBLISHED' | 'RECYCLED') {
    const copy = BULK_STATUS_COPY[status];
    const ids = selectedIds;
    setReasonRequest({
      description: copy.description(ids.length),
      onConfirm: reason => bulkStatusMutation.mutate({ ids, reason, status }),
      options: copy.options,
      title: copy.title
    });
  }

  /** 批量移动在选中目标题库后弹原因框，确认后再发出请求。 */
  function openBulkMove(targetBankId: string) {
    const ids = selectedIds;
    setReasonRequest({
      description: `将把 ${ids.length} 句移动到「${bankName(targetBankId)}」。`,
      onConfirm: reason => bulkMoveMutation.mutate({ bankId: targetBankId, ids, reason }),
      options: ['归类调整', '题库整理'],
      title: '批量移动题目'
    });
  }

  function openRestore(sentence: AdminSentence) {
    const excerpt = (sentence.zh ?? '').slice(0, 18);
    setReasonRequest({
      description: `恢复「${excerpt}…」并重新参与出题。`,
      onConfirm: reason => restoreMutation.mutate({ id: sentence.id, reason }),
      options: ['误删恢复', '内容已修正'],
      title: '恢复题目'
    });
  }

  const columns: ColumnsType<AdminSentence> = [
    {
      dataIndex: 'zh',
      key: 'zh',
      render: (_, record) => (
        <div className="min-w-0">
          <div>{record.zh && record.zh !== '' ? record.zh : '—'}</div>
          <Typography.Text className="font-mono text-12px" type="secondary">
            {bankName(record.bankId)} · {levelLabel(record.level)} ·{' '}
            {(record.tags ?? []).length > 0 ? (record.tags ?? []).join(' / ') : '无标签'}
          </Typography.Text>
        </div>
      ),
      title: '中文'
    },
    {
      dataIndex: 'status',
      key: 'status',
      render: (status: AdminSentence['status']) => (
        <Tag color={statusTagColor(status)}>{CONTENT_STATUS_LABELS[status] ?? status}</Tag>
      ),
      title: '状态',
      width: 100
    },
    {
      key: 'actions',
      render: (_, record) =>
        record.status === 'RECYCLED' ? (
          <Button
            disabled={restoreMutation.isPending}
            onClick={() => openRestore(record)}
            size="small"
            type="link"
          >
            恢复
          </Button>
        ) : (
          <Button onClick={() => setEditing(record)} size="small" type="link">
            编辑
          </Button>
        ),
      title: '操作',
      width: 100
    }
  ];

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title className="mt-0!" level={4}>
        题目
      </Typography.Title>

      <SentenceFilterBar
        banks={banks}
        draft={draft}
        onApply={applyFilters}
        onChange={updateDraft}
        onReset={resetFilters}
      />

      {banksQuery.isError ? (
        <PageError
          error={banksQuery.error}
          onRetry={() => banksQuery.refetch().catch(() => undefined)}
          title="题库选项加载失败"
        />
      ) : null}

      {selectedIds.length > 0 ? (
        <BulkActionBar
          banks={banks}
          count={selectedIds.length}
          movePending={bulkMoveMutation.isPending}
          onMove={openBulkMove}
          onStatus={openBulkStatus}
          statusPending={bulkStatusMutation.isPending}
        />
      ) : null}

      {sentencesQuery.isError ? (
        <PageError
          error={sentencesQuery.error}
          onRetry={() => sentencesQuery.refetch().catch(() => undefined)}
          title="题目加载失败"
        />
      ) : (
        <Table<AdminSentence>
          columns={columns}
          dataSource={rows}
          loading={sentencesQuery.isPending || sentencesQuery.isFetching}
          locale={{ emptyText: '没有匹配的题目。' }}
          pagination={{
            current: sentencesQuery.data?.page ?? page,
            onChange: handleTableChange,
            onShowSizeChange: handleShowSizeChange,
            pageSize: sentencesQuery.data?.size ?? size,
            showSizeChanger: true,
            showTotal: total => `共 ${total} 句`,
            total: sentencesQuery.data?.total ?? 0
          }}
          rowKey="id"
          rowSelection={{
            getCheckboxProps: record => ({ 'aria-label': `选择 ${record.zh ?? record.id}` }),
            onChange: keys => setSelectedIds(keys.map(String)),
            selectedRowKeys: selectedIds
          }}
          scroll={{ x: 900 }}
          size="middle"
        />
      )}

      <Typography.Paragraph className="mb-0!" type="secondary">
        共 {sentencesQuery.data?.total ?? 0} 句 · 已选 {selectedIds.length} 句
      </Typography.Paragraph>

      {editing ? (
        <SentenceEditModal
          banks={bankOptions}
          key={editing.id}
          onClose={() => setEditing(null)}
          sentence={editing}
        />
      ) : null}

      <SentenceReasonDialog
        onClose={() => setReasonRequest(null)}
        request={reasonRequest}
      />
    </div>
  );
}
