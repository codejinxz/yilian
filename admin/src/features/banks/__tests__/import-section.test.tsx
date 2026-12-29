import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { showErrorMessage, showSuccessMessage } from '@/config';
import { ImportSection } from '@/features/banks/components/import-section';
import type {
  BankView,
  ImportBatchDetail,
  ImportBatchView,
  ImportPreview,
  ImportRow,
  PageResponse
} from '@/service/api';
import { request } from '@/service/request';

vi.mock('@/service/request', () => ({ request: vi.fn() }));
vi.mock('@/config', () => ({
  showErrorMessage: vi.fn(),
  showInfoMessage: vi.fn(),
  showSuccessMessage: vi.fn(),
  showWarningMessage: vi.fn()
}));

const mockedRequest = vi.mocked(request);
const mockedShowError = vi.mocked(showErrorMessage);
const mockedShowSuccess = vi.mocked(showSuccessMessage);

interface CapturedRequest {
  data?: unknown;
  method?: string;
  params?: Record<string, unknown>;
  timeout?: number;
  url?: string;
}

interface MockApiOptions {
  banks?: BankView[];
  batches?: ImportBatchView[];
  override?: (config: CapturedRequest) => unknown | Promise<unknown> | undefined;
}

function bankRow(overrides: Partial<BankView> = {}): BankView {
  return {
    description: '可用题库',
    id: '2',
    name: '可用库',
    ownerId: null,
    sentenceCount: 2,
    status: 'PUBLISHED',
    version: 1,
    visibility: 'PRIVATE',
    ...overrides
  };
}

function importRow(overrides: Partial<ImportRow> = {}): ImportRow {
  return {
    errors: [],
    externalKey: null,
    rowNo: 1,
    sentenceId: null,
    sentenceVersionId: null,
    status: 'VALID',
    ...overrides
  };
}

function invalidRow(rowNo: number, message = '译文缺失'): ImportRow {
  return importRow({
    errors: [{ code: 'ROW_VALIDATION_FAILED', field: 'ref', message }],
    rowNo,
    status: 'INVALID'
  });
}

function batchView(overrides: Partial<ImportBatchView> = {}): ImportBatchView {
  return {
    bankId: '2',
    batchId: 'batch-0001',
    committedAt: null,
    createdAt: '2026-12-28T08:00:00Z',
    errorSummary: null,
    format: 'JSON',
    importedRows: 0,
    invalidRows: 0,
    originalFilename: 'questions.json',
    previewedAt: '2026-12-28T08:00:01Z',
    status: 'PREVIEWED',
    totalRows: 2,
    validRows: 2,
    ...overrides
  };
}

function batchDetail(batch: ImportBatchView, rows: ImportRow[]): ImportBatchDetail {
  return {
    batch: {
      bankId: batch.bankId,
      batchId: batch.batchId,
      committedAt: batch.committedAt ?? null,
      createdAt: batch.createdAt ?? '2026-12-28T08:00:00Z',
      errorSummary: batch.errorSummary ?? null,
      format: batch.format ?? 'JSON',
      importedRows: batch.importedRows,
      invalidRows: batch.invalidRows,
      originalFilename: batch.originalFilename ?? 'questions.json',
      previewedAt: batch.previewedAt ?? '2026-12-28T08:00:01Z',
      status: batch.status,
      totalRows: batch.totalRows,
      validRows: batch.validRows
    },
    rows: pageOf(rows, { page: 1, size: 100 })
  };
}

function previewResult(overrides: Partial<ImportPreview> = {}): ImportPreview {
  return {
    bankId: '2',
    batchId: 'batch-0001',
    errorSummary: null,
    format: 'JSON',
    invalidRows: 0,
    rows: [],
    status: 'PREVIEWED',
    totalRows: 2,
    validRows: 2,
    ...overrides
  };
}

function pageOf<T>(
  items: T[],
  overrides: { page?: number; size?: number; total?: number } = {}
): PageResponse<T> {
  const page = overrides.page ?? 1;
  const size = overrides.size ?? 10;
  const total = overrides.total ?? items.length;
  const totalPages = Math.ceil(total / size);
  return {
    hasNext: page < totalPages,
    items,
    page,
    size,
    total,
    totalPages
  };
}

function calls(): CapturedRequest[] {
  return mockedRequest.mock.calls.map(call => call[0] as unknown as CapturedRequest);
}

function callsTo(url: string, method = 'GET'): CapturedRequest[] {
  return calls().filter(call => call.url === url && (call.method ?? 'GET') === method);
}

function mockApi(options: MockApiOptions = {}) {
  mockedRequest.mockImplementation(async config => {
    const captured = config as unknown as CapturedRequest;
    const url = captured.url ?? '';
    const method = captured.method ?? 'GET';
    if (options.override) {
      const custom = await options.override(captured);
      if (custom !== undefined) {
        return custom;
      }
    }
    if (url === '/admin/banks' && method === 'GET') {
      return pageOf(options.banks ?? [], { page: 1, size: 100 });
    }
    if (url === '/admin/uploads' && method === 'GET') {
      return pageOf(options.batches ?? [], { page: 1, size: 5 });
    }
    throw new Error(`unexpected request: ${method} ${url}`);
  });
}

function renderSection() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } }
  });
  const view = render(
    <QueryClientProvider client={client}>
      <ImportSection />
    </QueryClientProvider>
  );
  return { client, ...view };
}

async function chooseOption(combobox: HTMLElement, optionLabel: string | RegExp) {
  fireEvent.mouseDown(combobox);
  const option = await screen.findByText(optionLabel, {
    selector: '.ant-select-item-option-content'
  });
  fireEvent.click(option);
}

function selectedBankText(): string | null {
  const content = document.querySelector('.ant-select-content');
  return content?.getAttribute('title') ?? content?.textContent ?? null;
}

function selectFile(input: HTMLElement, file: File) {
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  fireEvent.change(input);
}

function neverResolves<T>(): Promise<T> {
  return new Promise<T>(() => {
    // 故意保持挂起，模拟请求在用例断言前不返回
  });
}

describe('题库导入区', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    mockedShowError.mockReset();
    mockedShowSuccess.mockReset();
  });

  it('[AC-4] 加载目标题库过滤回收与停用题库，默认选择首个可用题库', async () => {
    mockApi({
      banks: [
        bankRow({ id: '9', name: '停用库', status: 'DISABLED' }),
        bankRow({ id: '8', name: '回收库', status: 'RECYCLED' }),
        bankRow({ id: '2', name: '可用库', status: 'PUBLISHED' }),
        bankRow({ id: '3', name: '草稿库', status: 'DRAFT' })
      ]
    });
    renderSection();

    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });
    expect(callsTo('/admin/banks').at(-1)?.params).toEqual({ page: 1, size: 100 });
    expect(callsTo('/admin/uploads').at(-1)?.params).toEqual({ page: 1, size: 5 });
    expect(await screen.findByText('暂无导入批次')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('combobox', { name: '导入目标题库' }));
    expect(
      await screen.findByText('草稿库', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument();
    expect(
      screen.queryByText('停用库', { selector: '.ant-select-item-option-content' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('回收库', { selector: '.ant-select-item-option-content' })
    ).not.toBeInTheDocument();
  });

  it('[AC-4] 文件类型与大小校验失败时不调用预览接口', async () => {
    mockApi({ banks: [bankRow()] });
    renderSection();
    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });

    const input = screen.getByLabelText('选择导入文件');
    selectFile(input, new File(['hello'], 'questions.txt', { type: 'text/plain' }));
    expect(await screen.findByText('只支持 CSV 或 JSON')).toBeInTheDocument();
    expect(callsTo('/admin/uploads/preview', 'POST')).toHaveLength(0);

    selectFile(input, new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.json'));
    expect(await screen.findByText('文件不能超过 5MB')).toBeInTheDocument();
    expect(callsTo('/admin/uploads/preview', 'POST')).toHaveLength(0);

    selectFile(input, new File(['zh,ref'], 'questions.csv', { type: 'text/csv' }));
    expect(await screen.findByText('questions.csv')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /重新选择/u }));
    expect(screen.queryByText('questions.csv')).not.toBeInTheDocument();
    expect(callsTo('/admin/uploads/preview', 'POST')).toHaveLength(0);
  });

  it('[AC-4] 拖拽 CSV 预览：FormData 携带 file/bankId/format 并展示汇总、错误摘要与错误行', async () => {
    const detail = batchDetail(
      batchView({
        bankId: '3',
        batchId: 'batch-0001',
        errorSummary: {
          code: 'ROW_VALIDATION_FAILED',
          message: '1 行未通过校验',
          sampleRows: [2],
          schemaVersion: 1
        },
        format: 'CSV',
        invalidRows: 1,
        totalRows: 3,
        validRows: 2
      }),
      [importRow({ rowNo: 1 }), invalidRow(2, '译文缺失'), importRow({ rowNo: 3 })]
    );
    mockApi({
      banks: [bankRow({ id: '2', name: '可用库' }), bankRow({ id: '3', name: '草稿库' })],
      override: config => {
        if (config.url === '/admin/uploads/preview' && config.method === 'POST') {
          return previewResult({
            bankId: '3',
            batchId: 'batch-0001',
            errorSummary: detail.batch.errorSummary,
            format: 'CSV',
            invalidRows: 1,
            rows: [invalidRow(2, '译文缺失')],
            totalRows: 3,
            validRows: 2
          });
        }
        if (config.url === '/admin/uploads/batch-0001' && (config.method ?? 'GET') === 'GET') {
          return detail;
        }
        return undefined;
      }
    });
    renderSection();
    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });

    await chooseOption(screen.getByRole('combobox', { name: '导入目标题库' }), '草稿库');
    expect(selectedBankText()).toBe('草稿库');

    const file = new File(['zh,ref\n你好世界,Hello world'], 'questions.csv', {
      type: 'text/csv'
    });
    fireEvent.drop(screen.getByRole('region', { name: '导入文件拖拽区' }), {
      dataTransfer: { files: [file] }
    });
    expect(await screen.findByText('questions.csv')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /开始预览/u }));

    await waitFor(() => {
      expect(callsTo('/admin/uploads/preview', 'POST')).toHaveLength(1);
    });
    const previewCall = callsTo('/admin/uploads/preview', 'POST')[0];
    expect(previewCall?.timeout).toBe(120_000);
    const formData = previewCall?.data as FormData;
    expect(formData).toBeInstanceOf(FormData);
    expect(formData.get('bankId')).toBe('3');
    expect(formData.get('format')).toBe('CSV');
    const uploaded = formData.get('file');
    expect(uploaded).toBeInstanceOf(File);
    expect((uploaded as File).name).toBe('questions.csv');

    expect(await screen.findByText('共 3 行，通过 2，失败 1')).toBeInTheDocument();
    expect(screen.getByText('待提交')).toBeInTheDocument();
    expect(screen.getByText('1 行未通过校验')).toBeInTheDocument();
    expect(screen.getByText('译文缺失')).toBeInTheDocument();
    expect(screen.getByText('未通过')).toBeInTheDocument();
    const detailCall = callsTo('/admin/uploads/batch-0001').at(-1);
    expect(detailCall?.params).toEqual({ page: 1, size: 100 });
    expect(screen.getByRole('button', { name: /提交 2 行入库/u })).toBeInTheDocument();
  });

  it('[AC-4] 批次错误行表最多展示前 100 条', async () => {
    const rows = Array.from({ length: 101 }, (_, index) =>
      invalidRow(index + 1, `第 ${index + 1} 行错误`)
    );
    const detail = batchDetail(
      batchView({ invalidRows: 101, totalRows: 101, validRows: 0 }),
      rows
    );
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/uploads/preview' && config.method === 'POST') {
          return previewResult({ invalidRows: 101, totalRows: 101, validRows: 0 });
        }
        if (config.url === '/admin/uploads/batch-0001') {
          return detail;
        }
        return undefined;
      }
    });
    renderSection();
    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });
    selectFile(screen.getByLabelText('选择导入文件'), new File(['[]'], 'questions.json'));
    fireEvent.click(screen.getByRole('button', { name: /开始预览/u }));

    expect(await screen.findByText('共 101 行，通过 0，失败 101')).toBeInTheDocument();
    const errorTable = screen.getByText('校验结果').closest('table');
    if (!errorTable) {
      throw new Error('错误行表未渲染');
    }
    expect(errorTable.querySelectorAll('tbody tr.ant-table-row')).toHaveLength(100);
  });

  it('[AC-4] 预览失败展示错误文案且不请求批次详情', async () => {
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/uploads/preview' && config.method === 'POST') {
          throw new Error('文件解析失败');
        }
        return undefined;
      }
    });
    renderSection();
    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });
    selectFile(screen.getByLabelText('选择导入文件'), new File(['{"bad":1}'], 'questions.json'));
    fireEvent.click(screen.getByRole('button', { name: /开始预览/u }));

    expect(await screen.findByText('文件解析失败')).toBeInTheDocument();
    expect(mockedShowError).toHaveBeenCalledWith('文件解析失败');
    expect(callsTo('/admin/uploads/batch-0001')).toHaveLength(0);
  });

  it('[AC-4] 批次详情加载失败展示错误并可重试', async () => {
    let detailCalls = 0;
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/uploads/preview' && config.method === 'POST') {
          return previewResult();
        }
        if (config.url === '/admin/uploads/batch-0001') {
          detailCalls += 1;
          if (detailCalls === 1) {
            throw new Error('详情不可用');
          }
          return batchDetail(batchView(), [importRow({ rowNo: 1 })]);
        }
        return undefined;
      }
    });
    renderSection();
    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });
    selectFile(screen.getByLabelText('选择导入文件'), new File(['[]'], 'questions.json'));
    fireEvent.click(screen.getByRole('button', { name: /开始预览/u }));

    expect(await screen.findByText('批次详情加载失败')).toBeInTheDocument();
    expect(screen.getByText('详情不可用')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^重\s*试$/u }));
    expect(await screen.findByText('共 2 行，通过 2，失败 0')).toBeInTheDocument();
    expect(detailCalls).toBe(2);
  });

  it('[AC-4] 提交批次调用 commitImport 无 body，并刷新详情、批次列表与相关缓存', async () => {
    let committed = false;
    const batchesListCalls: CapturedRequest[] = [];
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/uploads' && (config.method ?? 'GET') === 'GET') {
          batchesListCalls.push(config);
          return pageOf(
            committed ? [batchView({ importedRows: 2, status: 'COMMITTED' })] : [],
            { page: 1, size: 5 }
          );
        }
        if (config.url === '/admin/uploads/preview' && config.method === 'POST') {
          return previewResult({ format: 'JSON' });
        }
        if (config.url === '/admin/uploads/batch-0001' && (config.method ?? 'GET') === 'GET') {
          return committed
            ? batchDetail(
                batchView({
                  committedAt: '2026-12-28T08:05:00Z',
                  importedRows: 2,
                  status: 'COMMITTED'
                }),
                [importRow({ rowNo: 1 }), importRow({ rowNo: 2 })]
              )
            : batchDetail(batchView(), [importRow({ rowNo: 1 }), importRow({ rowNo: 2 })]);
        }
        if (config.url === '/admin/uploads/batch-0001/commit' && config.method === 'POST') {
          committed = true;
          return batchView({
            committedAt: '2026-12-28T08:05:00Z',
            importedRows: 2,
            status: 'COMMITTED'
          });
        }
        return undefined;
      }
    });
    const { client } = renderSection();
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });
    selectFile(screen.getByLabelText('选择导入文件'), new File(['[]'], 'questions.json'));
    fireEvent.click(screen.getByRole('button', { name: /开始预览/u }));

    const commitButton = await screen.findByRole('button', { name: /提交 2 行入库/u });
    expect(screen.getByText('待提交')).toBeInTheDocument();
    expect(batchesListCalls.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(commitButton);
    await waitFor(() => {
      expect(callsTo('/admin/uploads/batch-0001/commit', 'POST')).toHaveLength(1);
    });
    const commitCall = callsTo('/admin/uploads/batch-0001/commit', 'POST')[0];
    expect(commitCall?.data).toBeUndefined();
    expect(mockedShowSuccess).toHaveBeenCalledWith('已提交入库');

    expect((await screen.findAllByText('已提交')).length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByText('共 2 行，通过 2，失败 0，已入库 2')).toBeInTheDocument();
    expect(screen.getByText('回滚原因（必填，写审计）')).toBeInTheDocument();
    await waitFor(() => {
      expect(batchesListCalls.length).toBeGreaterThanOrEqual(3);
    });
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'sentences'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'banks'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'overview'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['audit-logs'] });
    });
  });

  it('[AC-4] 没有有效行时不提供提交按钮', async () => {
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/uploads/preview' && config.method === 'POST') {
          return previewResult({ invalidRows: 1, totalRows: 1, validRows: 0 });
        }
        if (config.url === '/admin/uploads/batch-0001') {
          return batchDetail(
            batchView({ invalidRows: 1, totalRows: 1, validRows: 0 }),
            [invalidRow(1, '中文过短')]
          );
        }
        return undefined;
      }
    });
    renderSection();
    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });
    selectFile(screen.getByLabelText('选择导入文件'), new File(['[]'], 'questions.json'));
    fireEvent.click(screen.getByRole('button', { name: /开始预览/u }));

    expect(await screen.findByText('没有通过校验的有效行，无法提交。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /提交.*入库/u })).not.toBeInTheDocument();
    expect(screen.getByText('中文过短')).toBeInTheDocument();
  });

  it('[AC-4] 历史已提交批次可查看并回滚，原因必填并发送 rollback body', async () => {
    let rolledBack = false;
    const rollbackBodies: unknown[] = [];
    const committedBatch = batchView({
      batchId: 'batch-committed',
      committedAt: '2026-12-28T08:05:00Z',
      importedRows: 2,
      invalidRows: 0,
      status: 'COMMITTED',
      totalRows: 2,
      validRows: 2
    });
    mockApi({
      banks: [bankRow()],
      batches: [committedBatch],
      override: config => {
        if (config.url === '/admin/uploads/batch-committed' && (config.method ?? 'GET') === 'GET') {
          const batch = rolledBack
            ? batchView({
                batchId: 'batch-committed',
                committedAt: '2026-12-28T08:05:00Z',
                importedRows: 2,
                status: 'ROLLED_BACK',
                totalRows: 2,
                validRows: 2
              })
            : committedBatch;
          return batchDetail(batch, [importRow({ rowNo: 1 }), importRow({ rowNo: 2 })]);
        }
        if (config.url === '/admin/uploads/batch-committed/rollback' && config.method === 'POST') {
          rollbackBodies.push(config.data);
          rolledBack = true;
          return batchView({
            batchId: 'batch-committed',
            committedAt: '2026-12-28T08:05:00Z',
            importedRows: 2,
            status: 'ROLLED_BACK',
            totalRows: 2,
            validRows: 2
          });
        }
        return undefined;
      }
    });
    renderSection();

    expect(await screen.findByText('batch-co')).toBeInTheDocument();
    expect(screen.getByText('已提交')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^查\s*看$/u }));

    expect(await screen.findByText('回滚原因（必填，写审计）')).toBeInTheDocument();
    const rollbackInput = screen.getByLabelText('回滚原因');
    const rollbackButton = screen.getByRole('button', { name: /回滚批次/u });
    expect(rollbackButton).toBeDisabled();
    fireEvent.change(rollbackInput, { target: { value: '误导入旧题库' } });
    expect(rollbackButton).not.toBeDisabled();
    fireEvent.click(rollbackButton);

    await waitFor(() => {
      expect(rollbackBodies[0]).toEqual({ reason: '误导入旧题库' });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已回滚批次');
    expect(await screen.findByText('已回滚')).toBeInTheDocument();
    expect(
      await screen.findByText('批次已回滚：题目进入回收站（软删），增量流将下发 tombstone。')
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('回滚原因')).not.toBeInTheDocument();
  });

  it('[AC-4] 回滚失败保留原因输入并提示错误', async () => {
    const committedBatch = batchView({
      batchId: 'batch-committed',
      committedAt: '2026-12-28T08:05:00Z',
      importedRows: 2,
      status: 'COMMITTED',
      totalRows: 2,
      validRows: 2
    });
    mockApi({
      banks: [bankRow()],
      batches: [committedBatch],
      override: config => {
        if (config.url === '/admin/uploads/batch-committed') {
          return batchDetail(committedBatch, [importRow({ rowNo: 1 })]);
        }
        if (config.url === '/admin/uploads/batch-committed/rollback' && config.method === 'POST') {
          throw new Error('回滚服务不可用');
        }
        return undefined;
      }
    });
    renderSection();

    expect(await screen.findByText('batch-co')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^查\s*看$/u }));
    const rollbackInput = await screen.findByLabelText('回滚原因');
    fireEvent.change(rollbackInput, { target: { value: '误导入旧题库' } });
    fireEvent.click(screen.getByRole('button', { name: /回滚批次/u }));

    await waitFor(() => {
      expect(mockedShowError).toHaveBeenCalledWith('回滚服务不可用');
    });
    expect(screen.getByText('回滚服务不可用')).toBeInTheDocument();
    expect(rollbackInput).toHaveValue('误导入旧题库');
  });

  it('[AC-4] 目标题库加载失败与批次列表加载失败可重试', async () => {
    let bankCalls = 0;
    let batchCalls = 0;
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/banks') {
          bankCalls += 1;
          if (bankCalls === 1) {
            throw new Error('题库接口异常');
          }
          return pageOf([bankRow()], { page: 1, size: 100 });
        }
        if (config.url === '/admin/uploads') {
          batchCalls += 1;
          if (batchCalls === 1) {
            throw new Error('批次接口异常');
          }
          return pageOf([], { page: 1, size: 5 });
        }
        return undefined;
      }
    });
    renderSection();

    expect(await screen.findByText('题库加载失败')).toBeInTheDocument();
    expect(screen.getByText('题库接口异常')).toBeInTheDocument();
    expect(await screen.findByText('批次列表加载失败')).toBeInTheDocument();
    expect(screen.getByText('批次接口异常')).toBeInTheDocument();

    const retryButtons = screen.getAllByRole('button', { name: /^重\s*试$/u });
    expect(retryButtons).toHaveLength(2);
    fireEvent.click(retryButtons[0] as HTMLElement);
    fireEvent.click(retryButtons[1] as HTMLElement);

    await waitFor(() => {
      expect(bankCalls).toBe(2);
      expect(batchCalls).toBe(2);
    });
    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });
    expect(await screen.findByText('暂无导入批次')).toBeInTheDocument();
  });

  it('[AC-4] 批次列表与详情加载中展示 loading 态', async () => {
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/uploads/preview' && config.method === 'POST') {
          return previewResult();
        }
        if (config.url === '/admin/uploads/batch-0001') {
          return neverResolves();
        }
        return undefined;
      }
    });
    renderSection();
    await waitFor(() => {
      expect(selectedBankText()).toBe('可用库');
    });
    selectFile(screen.getByLabelText('选择导入文件'), new File(['[]'], 'questions.json'));
    fireEvent.click(screen.getByRole('button', { name: /开始预览/u }));
    expect(await screen.findByText('正在载入批次详情…')).toBeInTheDocument();
  });
});
