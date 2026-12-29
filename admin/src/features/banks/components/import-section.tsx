import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Input, Select, Space, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { type DragEvent, useRef, useState } from 'react';

import { showErrorMessage, showSuccessMessage } from '@/config';
import {
  IMPORT_ROW_STATUS_LABELS,
  IMPORT_STATUS_LABELS,
  formatDateTime,
  getErrorMessage,
  statusTagColor
} from '@/features/admin-shared';
import { PageError } from '@/features/admin-shared/components';
import {
  type ImportBatchDetail,
  type ImportBatchView,
  type ImportRow,
  commitImport,
  getAdminBanks,
  getImportBatch,
  getImportBatches,
  previewImport,
  rollbackImport
} from '@/service/api';

const MAX_BYTES = 5 * 1024 * 1024;
const PREVIEW_ROWS_LIMIT = 100;
const RECENT_BATCH_PAGE_SIZE = 5;

const ERROR_ROW_COLUMNS: ColumnsType<ImportRow> = [
  {
    dataIndex: 'rowNo',
    key: 'rowNo',
    title: '行',
    width: 70
  },
  {
    dataIndex: 'status',
    key: 'status',
    render: (status: ImportRow['status']) => {
      const color = status === 'INVALID' ? 'error' : statusTagColor(status);
      return <Tag color={color}>{IMPORT_ROW_STATUS_LABELS[status] ?? status}</Tag>;
    },
    title: '状态',
    width: 100
  },
  {
    key: 'errors',
    render: (_, row) =>
      row.errors.length > 0 ? row.errors.map(error => error.message).join('；') : '—',
    title: '校验结果'
  }
];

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
 * 由文件扩展名推断声明格式。
 * @param filename 文件名
 * @returns CSV 或 JSON
 */
function formatOf(filename: string): 'CSV' | 'JSON' {
  return /\.csv$/iu.test(filename) ? 'CSV' : 'JSON';
}

/**
 * 批次汇总文案：总行数、通过、失败与已入库数量。
 * @param batch 批次视图
 * @returns 可直接展示的汇总文本
 */
function batchSummaryText(batch: ImportBatchView): string {
  let text = `共 ${batch.totalRows} 行，通过 ${batch.validRows}，失败 ${batch.invalidRows}`;
  if (batch.importedRows > 0) {
    text += `，已入库 ${batch.importedRows}`;
  }
  return text;
}

interface BatchDetailPanelProps {
  batch: ImportBatchView;
  commitPending: boolean;
  onCommit: () => void;
  onRollback: () => void;
  onRollbackReasonChange: (value: string) => void;
  rollbackError: string | null;
  rollbackPending: boolean;
  rollbackReason: string;
  rows: ImportRow[];
}

/**
 * 当前批次详情：汇总、错误摘要与错误行表、提交与回滚操作。
 * @param props 批次与操作回调
 */
function BatchDetailPanel({
  batch,
  commitPending,
  onCommit,
  onRollback,
  onRollbackReasonChange,
  rollbackError,
  rollbackPending,
  rollbackReason,
  rows
}: BatchDetailPanelProps) {
  const errorRows = rows
    .filter(row => row.status === 'INVALID' || row.errors.length > 0)
    .slice(0, PREVIEW_ROWS_LIMIT);

  return (
    <div className="flex flex-col gap-12px">
      <Space className="flex-wrap" wrap>
        <Typography.Text className="font-mono">批次 {batch.batchId.slice(0, 8)}</Typography.Text>
        <Tag color={statusTagColor(batch.status)}>
          {IMPORT_STATUS_LABELS[batch.status] ?? batch.status}
        </Tag>
        <Typography.Text>{batchSummaryText(batch)}</Typography.Text>
      </Space>

      {batch.errorSummary ? (
        <Alert showIcon title={batch.errorSummary.message} type="error" />
      ) : null}

      {errorRows.length > 0 ? (
        <Table<ImportRow>
          columns={ERROR_ROW_COLUMNS}
          dataSource={errorRows}
          locale={{ emptyText: '没有错误行' }}
          pagination={false}
          rowKey="rowNo"
          size="small"
        />
      ) : null}

      {batch.status === 'PREVIEWED' && batch.validRows > 0 ? (
        <div className="flex justify-end">
          <Button
            disabled={commitPending || batch.validRows <= 0}
            loading={commitPending}
            onClick={onCommit}
            type="primary"
          >
            {commitPending ? '提交中…' : `提交 ${batch.validRows} 行入库`}
          </Button>
        </div>
      ) : null}

      {batch.status === 'PREVIEWED' && batch.validRows === 0 ? (
        <Typography.Text type="secondary">没有通过校验的有效行，无法提交。</Typography.Text>
      ) : null}

      {batch.status === 'COMMITTED' ? (
        <div className="border-t border-dashed pt-12px">
          <label htmlFor="rollback-reason">
            <Typography.Text type="secondary">回滚原因（必填，写审计）</Typography.Text>
          </label>
          <Space className="mt-8px flex-wrap" wrap>
            <Input
              aria-label="回滚原因"
              id="rollback-reason"
              onChange={event => onRollbackReasonChange(event.target.value)}
              placeholder="例如：误导入旧题库"
              style={{ width: 280 }}
              value={rollbackReason}
            />
            <Button
              disabled={rollbackPending || rollbackReason.trim() === ''}
              loading={rollbackPending}
              onClick={onRollback}
              type="primary"
            >
              回滚批次
            </Button>
          </Space>
          {rollbackError ? <Alert showIcon title={rollbackError} type="error" /> : null}
        </div>
      ) : null}

      {batch.status === 'ROLLED_BACK' ? (
        <Typography.Paragraph className="mb-0!" type="secondary">
          批次已回滚：题目进入回收站（软删），增量流将下发 tombstone。
        </Typography.Paragraph>
      ) : null}
    </div>
  );
}

interface RecentBatchesProps {
  bankName: (bankId: string) => string;
  batches: ImportBatchView[];
  error: unknown;
  isError: boolean;
  loading: boolean;
  onRetry: () => void;
  onView: (batchId: string) => void;
}

/**
 * 最近导入批次列表：可切换查看历史批次详情与回滚。
 * @param props 批次列表与操作回调
 */
function RecentBatches({
  bankName,
  batches,
  error,
  isError,
  loading,
  onRetry,
  onView
}: RecentBatchesProps) {
  const columns: ColumnsType<ImportBatchView> = [
    {
      dataIndex: 'batchId',
      key: 'batchId',
      render: (batchId: string) => <span className="font-mono">{batchId.slice(0, 8)}</span>,
      title: '批次'
    },
    {
      dataIndex: 'bankId',
      key: 'bankId',
      render: (bankId: string) => bankName(bankId),
      title: '目标题库'
    },
    {
      dataIndex: 'status',
      key: 'status',
      render: (status: ImportBatchView['status']) => (
        <Tag color={statusTagColor(status)}>{IMPORT_STATUS_LABELS[status] ?? status}</Tag>
      ),
      title: '状态',
      width: 100
    },
    {
      key: 'rows',
      render: (_, record) => `共 ${record.totalRows} 行，通过 ${record.validRows}`,
      title: '行数'
    },
    {
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string | undefined) => (
        <span className="font-mono">{formatDateTime(value)}</span>
      ),
      title: '创建时间'
    },
    {
      key: 'actions',
      render: (_, record) => (
        <Button onClick={() => onView(record.batchId)} size="small" type="link">
          查看
        </Button>
      ),
      title: '操作',
      width: 80
    }
  ];

  if (isError) {
    return <PageError error={error} onRetry={onRetry} title="批次列表加载失败" />;
  }

  return (
    <Table<ImportBatchView>
      columns={columns}
      dataSource={batches}
      loading={loading}
      locale={{ emptyText: '暂无导入批次' }}
      pagination={false}
      rowKey="batchId"
      scroll={{ x: 720 }}
      size="small"
    />
  );
}

interface ImportTargetPickerProps {
  banks: Array<{ id: string; name: string }>;
  banksError: unknown;
  banksErrorState: boolean;
  banksPending: boolean;
  disabled: boolean;
  onChange: (bankId: string) => void;
  onRetry: () => void;
  value: string;
}

/**
 * 导入目标题库选择器：加载、错误与空题库提示，并展示可用题库下拉。
 * @param props 题库状态与选择回调
 */
function ImportTargetPicker({
  banks,
  banksError,
  banksErrorState,
  banksPending,
  disabled,
  onChange,
  onRetry,
  value
}: ImportTargetPickerProps) {
  return (
    <>
      <Space align="center" wrap>
        <Typography.Text type="secondary">导入到</Typography.Text>
        <Select
          aria-label="导入目标题库"
          disabled={disabled}
          loading={banksPending}
          onChange={next => onChange(next ?? '')}
          options={banks.map(bank => ({ label: bank.name, value: bank.id }))}
          placeholder="（暂无可用题库）"
          style={{ minWidth: 220 }}
          value={value === '' ? undefined : value}
        />
      </Space>
      {banksErrorState ? (
        <PageError error={banksError} onRetry={onRetry} title="题库加载失败" />
      ) : null}
      {!banksPending && !banksErrorState && banks.length === 0 ? (
        <Typography.Text type="secondary">
          暂无可用题库，请先在题库页新建或恢复题库。
        </Typography.Text>
      ) : null}
    </>
  );
}

interface ImportDropzoneProps {
  disabled: boolean;
  file: File | null;
  onChoose: (file: File | null) => void;
  onReselect: () => void;
  onStartPreview: () => void;
  previewPending: boolean;
  showFileActions: boolean;
  startDisabled: boolean;
}

/**
 * 导入文件拖拽与选择区：校验入口统一回调给页面，拖拽仅做交互反馈。
 * @param props 文件、禁用状态与操作回调
 */
function ImportDropzone({
  disabled,
  file,
  onChoose,
  onReselect,
  onStartPreview,
  previewPending,
  showFileActions,
  startDisabled
}: ImportDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    if (disabled) {
      return;
    }
    onChoose(event.dataTransfer.files?.[0] ?? null);
  }

  function handleReselect() {
    if (inputRef.current) {
      inputRef.current.value = '';
    }
    onReselect();
  }

  return (
    <>
      <div
        aria-label="导入文件拖拽区"
        className={
          dragOver
            ? 'flex flex-wrap items-center justify-between gap-16px rounded-8px border border-dashed border-[#b23a2e] p-24px'
            : 'flex flex-wrap items-center justify-between gap-16px rounded-8px border border-dashed p-24px'
        }
        onDragLeave={() => setDragOver(false)}
        onDragOver={event => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDrop={handleDrop}
        role="region"
      >
        <div>
          <Typography.Text>拖入 JSON / CSV，或点右侧选择文件</Typography.Text>
          <Typography.Paragraph className="mb-0!" type="secondary">
            单文件上限 5MB · 先预览校验再确认入库
          </Typography.Paragraph>
        </div>
        <Button disabled={disabled} onClick={() => inputRef.current?.click()} type="default">
          选择文件
        </Button>
        <input
          accept=".csv,.json,text/csv,application/json"
          aria-label="选择导入文件"
          className="hidden"
          disabled={disabled}
          onChange={event => onChoose(event.target.files?.[0] ?? null)}
          ref={inputRef}
          type="file"
        />
      </div>

      {showFileActions && file ? (
        <Space className="flex-wrap" wrap>
          <Typography.Text className="font-mono" type="secondary">
            {file.name}
          </Typography.Text>
          <Button onClick={handleReselect} type="link">
            重新选择
          </Button>
          <Button
            disabled={previewPending || startDisabled}
            loading={previewPending}
            onClick={onStartPreview}
            type="primary"
          >
            {previewPending ? '预览中…' : '开始预览'}
          </Button>
        </Space>
      ) : null}
    </>
  );
}

interface BatchDetailStateProps {
  batchId: string | null;
  commitPending: boolean;
  data: ImportBatchDetail | undefined;
  error: unknown;
  isError: boolean;
  isPending: boolean;
  onCommit: (batch: ImportBatchView) => void;
  onRetry: () => void;
  onRollback: (batch: ImportBatchView) => void;
  onRollbackReasonChange: (value: string) => void;
  rollbackError: string | null;
  rollbackPending: boolean;
  rollbackReason: string;
}

/**
 * 当前批次详情状态机：加载、错误重试与批次面板。
 * @param props 批次详情查询状态与操作回调
 */
function BatchDetailState({
  batchId,
  commitPending,
  data,
  error,
  isError,
  isPending,
  onCommit,
  onRetry,
  onRollback,
  onRollbackReasonChange,
  rollbackError,
  rollbackPending,
  rollbackReason
}: BatchDetailStateProps) {
  if (batchId === null) {
    return null;
  }
  if (isPending) {
    return (
      <Space align="center">
        <Spin size="small" />
        <Typography.Text type="secondary">正在载入批次详情…</Typography.Text>
      </Space>
    );
  }
  if (isError) {
    return <PageError error={error} onRetry={onRetry} title="批次详情加载失败" />;
  }
  if (!data) {
    return null;
  }
  return (
    <BatchDetailPanel
      batch={data.batch}
      commitPending={commitPending}
      onCommit={() => onCommit(data.batch)}
      onRollback={() => onRollback(data.batch)}
      onRollbackReasonChange={onRollbackReasonChange}
      rollbackError={rollbackError}
      rollbackPending={rollbackPending}
      rollbackReason={rollbackReason}
      rows={data.rows.items}
    />
  );
}

/**
 * 题库导入区：选择文件与目标题库 → 同步预览 → 确认提交入库 → 可回滚。
 * 批次与行级校验结果均来自真实管理端端点，不伪造预览或提交数据。
 */
export function ImportSection() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bankId, setBankId] = useState('');
  const [rollbackReason, setRollbackReason] = useState('');
  const [rollbackError, setRollbackError] = useState<string | null>(null);

  const banksQuery = useQuery({
    queryFn: ({ signal }) => getAdminBanks({ page: 1, size: 100 }, signal),
    queryKey: ['admin', 'banks', 'options'],
    retry: false
  });

  const allBanks = banksQuery.data?.items ?? [];
  const availableBanks = allBanks.filter(
    bank => bank.status !== 'RECYCLED' && bank.status !== 'DISABLED'
  );
  const effectiveBankId = bankId !== '' ? bankId : (availableBanks[0]?.id ?? '');
  const bankName = (id: string) => allBanks.find(bank => bank.id === id)?.name ?? id;

  const batchesQuery = useQuery({
    queryFn: ({ signal }) =>
      getImportBatches({ page: 1, size: RECENT_BATCH_PAGE_SIZE }, signal),
    queryKey: ['admin', 'uploads', 'list', { page: 1, size: RECENT_BATCH_PAGE_SIZE }],
    retry: false
  });

  const detailQuery = useQuery({
    enabled: batchId !== null,
    queryFn: ({ signal }) =>
      getImportBatch(batchId ?? '', { page: 1, size: PREVIEW_ROWS_LIMIT }, signal),
    queryKey: ['admin', 'uploads', 'detail', batchId, { page: 1, size: PREVIEW_ROWS_LIMIT }],
    retry: false
  });

  const previewMutation = useMutation({
    mutationFn: (input: { bankId: string; file: File }) => {
      const formData = new FormData();
      formData.append('file', input.file, input.file.name);
      formData.append('bankId', input.bankId);
      formData.append('format', formatOf(input.file.name));
      return previewImport(formData);
    },
    onError: cause => {
      const message = getErrorMessage(cause, '预览失败');
      setError(message);
      showErrorMessage(message);
    },
    onSuccess: result => {
      setBatchId(result.batchId);
      setError(null);
      setRollbackError(null);
      setRollbackReason('');
      queryClient
        .invalidateQueries({ queryKey: ['admin', 'uploads', 'list'] })
        .catch(() => undefined);
    }
  });

  const commitMutation = useMutation({
    mutationFn: (id: string) => commitImport(id),
    onError: cause => {
      const message = getErrorMessage(cause, '提交失败');
      setError(message);
      showErrorMessage(message);
    },
    onSuccess: () => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      showSuccessMessage('已提交入库');
    }
  });

  const rollbackMutation = useMutation({
    mutationFn: (input: { batchId: string; reason: string }) =>
      rollbackImport(input.batchId, { reason: input.reason }),
    onError: cause => {
      const message = getErrorMessage(cause, '回滚失败');
      setRollbackError(message);
      showErrorMessage(message);
    },
    onSuccess: () => {
      setRollbackReason('');
      setRollbackError(null);
      invalidateContentQueries(queryClient).catch(() => undefined);
      showSuccessMessage('已回滚批次');
    }
  });

  const detailBatch = detailQuery.data?.batch;
  const committed = detailBatch?.status === 'COMMITTED';
  const fileInputDisabled = previewMutation.isPending || commitMutation.isPending || committed;

  /** 文件选择的统一入口：清掉上一轮状态，做体量与格式的前端校验。 */
  function choose(selected: File | null) {
    setError(null);
    setBatchId(null);
    setRollbackReason('');
    setRollbackError(null);
    setFile(null);
    if (!selected) {
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError('文件不能超过 5MB');
      return;
    }
    if (!/\.(csv|json)$/iu.test(selected.name)) {
      setError('只支持 CSV 或 JSON');
      return;
    }
    setFile(selected);
  }

  function handleReselect() {
    setFile(null);
    setError(null);
  }

  function handleStartPreview() {
    if (!file) {
      return;
    }
    if (effectiveBankId === '') {
      setError('请先选择导入目标题库');
      return;
    }
    setError(null);
    previewMutation.mutate({ bankId: effectiveBankId, file });
  }

  function handleCommit(batch: ImportBatchView) {
    if (batch.validRows <= 0) {
      return;
    }
    setError(null);
    commitMutation.mutate(batch.batchId);
  }

  function handleRollback(batch: ImportBatchView) {
    const reason = rollbackReason.trim();
    if (reason === '') {
      return;
    }
    setRollbackError(null);
    rollbackMutation.mutate({ batchId: batch.batchId, reason });
  }

  function handleViewBatch(id: string) {
    setBatchId(id);
    setRollbackReason('');
    setRollbackError(null);
    setError(null);
  }

  return (
    <div className="flex flex-col gap-16px">
      <ImportTargetPicker
        banks={availableBanks}
        banksError={banksQuery.error}
        banksErrorState={banksQuery.isError}
        banksPending={banksQuery.isPending}
        disabled={previewMutation.isPending || committed}
        onChange={setBankId}
        onRetry={() => banksQuery.refetch().catch(() => undefined)}
        value={effectiveBankId}
      />

      <ImportDropzone
        disabled={fileInputDisabled}
        file={file}
        onChoose={choose}
        onReselect={handleReselect}
        onStartPreview={handleStartPreview}
        previewPending={previewMutation.isPending}
        showFileActions={file !== null && batchId === null}
        startDisabled={effectiveBankId === ''}
      />

      {error ? <Alert showIcon title={error} type="error" /> : null}

      <BatchDetailState
        batchId={batchId}
        commitPending={commitMutation.isPending}
        data={detailQuery.data}
        error={detailQuery.error}
        isError={detailQuery.isError}
        isPending={detailQuery.isPending}
        onCommit={handleCommit}
        onRetry={() => detailQuery.refetch().catch(() => undefined)}
        onRollback={handleRollback}
        onRollbackReasonChange={setRollbackReason}
        rollbackError={rollbackError}
        rollbackPending={rollbackMutation.isPending}
        rollbackReason={rollbackReason}
      />

      <div className="flex flex-col gap-8px">
        <Typography.Title level={5}>最近导入批次</Typography.Title>
        <RecentBatches
          bankName={bankName}
          batches={batchesQuery.data?.items ?? []}
          error={batchesQuery.error}
          isError={batchesQuery.isError}
          loading={batchesQuery.isPending || batchesQuery.isFetching}
          onRetry={() => batchesQuery.refetch().catch(() => undefined)}
          onView={handleViewBatch}
        />
      </div>
    </div>
  );
}

export default ImportSection;
