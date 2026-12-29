import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { showErrorMessage, showInfoMessage, showSuccessMessage } from '@/config';
import GenerationPage from '@/features/generation/generation-page';
import type { BankPage, BankView } from '@/service/api/banks';
import type { PageResponse } from '@/service/api/common';
import type { ImportBatchView } from '@/service/api/uploads';
import { request } from '@/service/request';

vi.mock('@/service/request', () => ({ request: vi.fn() }));
vi.mock('@/config', () => ({
  showErrorMessage: vi.fn(),
  showInfoMessage: vi.fn(),
  showSuccessMessage: vi.fn(),
  showWarningMessage: vi.fn()
}));

const mockedRequest = vi.mocked(request);

interface RequestConfig {
  data?: unknown;
  method?: string;
  params?: Record<string, unknown>;
  signal?: AbortSignal;
  url?: string;
}

interface MockHandlers {
  banks?: () => unknown | Promise<unknown>;
  batches?: () => unknown | Promise<unknown>;
  importHandler?: (config: RequestConfig) => unknown | Promise<unknown>;
  rollbackHandler?: (config: RequestConfig) => unknown | Promise<unknown>;
}

function makeBank(overrides: Partial<BankView> & Pick<BankView, 'id' | 'name' | 'status'>): BankView {
  return {
    description: null,
    ownerId: null,
    sentenceCount: 0,
    version: 0,
    visibility: 'PUBLIC',
    ...overrides
  };
}

const BANKS: BankView[] = [
  makeBank({ id: '1', name: '官方四级', sentenceCount: 12, status: 'PUBLISHED' }),
  makeBank({ id: '2', name: '已停用题库', status: 'DISABLED' }),
  makeBank({ id: '3', name: '回收站题库', status: 'RECYCLED' }),
  makeBank({ id: '4', name: '旅行英语', sentenceCount: 5, status: 'PUBLISHED' })
];

function banksPage(items: BankView[] = BANKS): BankPage {
  return { hasNext: false, items, page: 1, size: 100, total: items.length, totalPages: items.length > 0 ? 1 : 0 };
}

function makeBatch(
  overrides: Partial<ImportBatchView> & Pick<ImportBatchView, 'batchId' | 'status'>
): ImportBatchView {
  return {
    bankId: '1',
    createdAt: new Date().toISOString(),
    importedRows: 3,
    invalidRows: 0,
    totalRows: 3,
    validRows: 3,
    ...overrides
  };
}

function batchesPage(items: ImportBatchView[] = []): PageResponse<ImportBatchView> {
  return {
    hasNext: false,
    items,
    page: 1,
    size: 5,
    total: items.length,
    totalPages: items.length > 0 ? 1 : 0
  };
}

const validItem = {
  blank: [1],
  chunks: [
    { answers: ['As living standards improve'], zh: '随着生活水平提高' },
    { answers: ['people pay more attention to health'], zh: '人们更关注健康' }
  ],
  level: 'CET4',
  note: '注意主谓一致与短语搭配，pay attention to 后接名词。',
  ref: 'As living standards improve, people pay more attention to health.',
  tags: ['搭配'],
  zh: '随着生活水平提高，人们更关注健康。'
};

const invalidNoNoteItem = {
  blank: [0],
  chunks: [{ answers: ['No note sentence'], zh: '没有解析的句子示例' }],
  level: 'CET4',
  ref: 'No note sentence.',
  tags: ['搭配'],
  zh: '没有解析的句子示例'
};

/** 模拟请求层抛出的带后端信封 message 的 AxiosError 形状错误。 */
function backendError(message: string) {
  return Object.assign(new Error('request failed'), { response: { data: { message } } });
}

function installRequestMock(handlers: MockHandlers = {}) {
  mockedRequest.mockImplementation((rawConfig: unknown) => {
    const config = rawConfig as RequestConfig;
    if (config.url === '/admin/banks') {
      return Promise.resolve(handlers.banks ? handlers.banks() : banksPage());
    }
    if (config.url === '/admin/uploads') {
      return Promise.resolve(handlers.batches ? handlers.batches() : batchesPage());
    }
    if (config.url === '/admin/generation/import' && handlers.importHandler) {
      return Promise.resolve(handlers.importHandler(config));
    }
    if (config.url?.endsWith('/rollback') && handlers.rollbackHandler) {
      return Promise.resolve(handlers.rollbackHandler(config));
    }
    return Promise.reject(new Error(`未预期的请求：${config.url ?? ''}`));
  });
}

function configsFor(predicate: (config: RequestConfig) => boolean) {
  return mockedRequest.mock.calls
    .map(call => call[0] as unknown as RequestConfig)
    .filter(predicate);
}

function configsByUrl(url: string) {
  return configsFor(config => config.url === url);
}

function lastConfigByUrl(url: string) {
  const list = configsByUrl(url);
  return list[list.length - 1];
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <QueryClientProvider client={client}>
        <GenerationPage />
      </QueryClientProvider>
    </ConfigProvider>
  );
  return { client, ...view };
}

async function chooseSelectOption(ariaLabel: string, optionText: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: ariaLabel }));
  fireEvent.click(await screen.findByText(optionText, { selector: '.ant-select-item-option-content' }));
}

function stubClipboard(writeText?: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined
  });
}

describe('出题页', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    vi.mocked(showErrorMessage).mockReset();
    vi.mocked(showInfoMessage).mockReset();
    vi.mocked(showSuccessMessage).mockReset();
    stubClipboard(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    stubClipboard(undefined);
  });

  it('[AC-6] 加载题库并过滤停用与回收站，默认选中第一个可用题库', async () => {
    installRequestMock();
    renderPage();

    await waitFor(() => expect(configsByUrl('/admin/banks')).toHaveLength(1));
    expect(lastConfigByUrl('/admin/banks')?.params).toEqual({ page: 1, size: 100 });
    await waitFor(() => expect(configsByUrl('/admin/uploads')).toHaveLength(1));
    expect(lastConfigByUrl('/admin/uploads')?.params).toEqual({ page: 1, size: 5 });

    expect(await screen.findByText('官方四级')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '导入目标题库' }));
    expect(
      await screen.findByText('旅行英语', { selector: '.ant-select-item-option-content' })
    ).toBeInTheDocument();
    expect(screen.queryByText('已停用题库', { selector: '.ant-select-item-option-content' })).toBeNull();
    expect(screen.queryByText('回收站题库', { selector: '.ant-select-item-option-content' })).toBeNull();
  });

  it('[AC-6] 生成 Prompt 写入表单输入并展示字数与估算 tokens', async () => {
    installRequestMock();
    renderPage();
    await screen.findByText('官方四级');

    fireEvent.change(screen.getByLabelText('目标 / 场景'), { target: { value: '出国旅游' } });
    await chooseSelectOption('难度', '雅思');
    await chooseSelectOption('数量', '30 句');
    fireEvent.click(screen.getByRole('button', { name: /^时\s*态$/ }));
    fireEvent.click(screen.getByRole('button', { name: /^从\s*句$/ }));
    expect(screen.getByRole('button', { name: /^搭\s*配$/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^时\s*态$/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('补充要求'), { target: { value: '偏商务场景' } });

    fireEvent.click(screen.getByRole('button', { name: /生成\s*Prompt/ }));

    const preview = screen.getByLabelText('Prompt 预览') as HTMLTextAreaElement;
    expect(preview.value).toContain('请生成 30 道「中译英」练习题，用于「出国旅游」，难度对应 雅思。');
    expect(preview.value).toContain('6. 只考这些考点：搭配、时态、从句。');
    expect(preview.value).toContain('8. 补充要求：偏商务场景\n');
    expect(preview.value).toContain('"level": "IELTS"');
    expect(
      screen.getByText(
        `${preview.value.length} 字 · 约 ${Math.round(preview.value.length / 2)} tokens`
      )
    ).toBeInTheDocument();
    expect(showSuccessMessage).toHaveBeenCalledWith('Prompt 已生成，可以复制');
  });

  it('[AC-6] 复制 Prompt 需要先生成并写入剪贴板', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    installRequestMock();
    renderPage();
    await screen.findByText('官方四级');

    fireEvent.click(screen.getByRole('button', { name: /复制\s*Prompt/ }));
    expect(showErrorMessage).toHaveBeenCalledWith('先生成 Prompt');
    expect(writeText).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /生成\s*Prompt/ }));
    fireEvent.click(screen.getByRole('button', { name: /复制\s*Prompt/ }));

    const preview = screen.getByLabelText('Prompt 预览') as HTMLTextAreaElement;
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(preview.value));
    expect(showSuccessMessage).toHaveBeenCalledWith('已复制到剪贴板');
  });

  it('[AC-6] 剪贴板不可用或写入失败时提示失败且不伪造成功', async () => {
    stubClipboard(undefined);
    installRequestMock();
    renderPage();
    await screen.findByText('官方四级');
    fireEvent.click(screen.getByRole('button', { name: /生成\s*Prompt/ }));

    fireEvent.click(screen.getByRole('button', { name: /复制\s*Prompt/ }));
    await waitFor(() => expect(showErrorMessage).toHaveBeenCalledWith('复制失败，请手动全选'));
    expect(showSuccessMessage).not.toHaveBeenCalledWith('已复制到剪贴板');

    vi.mocked(showErrorMessage).mockClear();
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    stubClipboard(writeText);
    fireEvent.click(screen.getByRole('button', { name: /复制\s*Prompt/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    await waitFor(() => expect(showErrorMessage).toHaveBeenCalledWith('复制失败，请手动全选'));
    expect(showSuccessMessage).not.toHaveBeenCalledWith('已复制到剪贴板');
  });

  it('[AC-6] 粘贴 JSON 校验展示逐行结果与合法数量，修改后可重新校验', async () => {
    installRequestMock();
    renderPage();
    await screen.findByText('官方四级');

    fireEvent.change(screen.getByLabelText('粘贴 JSON'), {
      target: { value: JSON.stringify([validItem, invalidNoNoteItem]) }
    });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));

    expect(screen.getByText('解析 2 行 · 1 行通过')).toBeInTheDocument();
    expect(screen.getByText('1 行通过')).toBeInTheDocument();
    expect(screen.getByText(validItem.zh)).toBeInTheDocument();
    expect(screen.getByText(invalidNoNoteItem.zh)).toBeInTheDocument();
    expect(screen.getByText('通过')).toBeInTheDocument();
    expect(screen.getAllByText('缺解析').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: '导入通过的句子' })).toBeEnabled();

    fireEvent.change(screen.getByLabelText('粘贴 JSON'), {
      target: { value: JSON.stringify([validItem]) }
    });
    expect(screen.queryByText('解析 2 行 · 1 行通过')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '导入通过的句子' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    expect(await screen.findByText('解析 1 行 · 1 行通过')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导入通过的句子' })).toBeEnabled();
  });

  it('[AC-6] 粘贴为空或非法 JSON 时校验给出提示并禁用导入', async () => {
    installRequestMock();
    renderPage();
    await screen.findByText('官方四级');

    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    expect(screen.getByText('先粘贴 AI 返回的 JSON')).toBeInTheDocument();
    expect(screen.getByText('解析 1 行 · 0 行通过')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导入通过的句子' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText('粘贴 JSON'), { target: { value: '{bad' } });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    expect(screen.getByText(/JSON 解析失败/)).toBeInTheDocument();
    expect(screen.getByText('解析 1 行 · 0 行通过')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导入通过的句子' })).toBeDisabled();
  });

  it('[AC-6] 导入提交目标题库与固定原因，提交中禁用，成功后清空并失效相关查询', async () => {
    let resolveImport!: (batch: ImportBatchView) => void;
    const importPromise = new Promise<ImportBatchView>(resolve => {
      resolveImport = resolve;
    });
    const committedBatch = makeBatch({
      bankId: '4',
      batchId: 'gen-batch-1',
      importedRows: 1,
      status: 'COMMITTED',
      validRows: 1
    });
    installRequestMock({
      importHandler: () => importPromise
    });
    const { client } = renderPage();
    await screen.findByText('官方四级');

    fireEvent.mouseDown(screen.getByRole('combobox', { name: '导入目标题库' }));
    fireEvent.click(
      await screen.findByText('旅行英语', { selector: '.ant-select-item-option-content' })
    );
    await waitFor(() => {
      const selected = screen
        .getByRole('combobox', { name: '导入目标题库' })
        .closest('.ant-select')
        ?.querySelector('.ant-select-content');
      expect(selected?.textContent).toBe('旅行英语');
    });

    fireEvent.change(screen.getByLabelText('粘贴 JSON'), {
      target: { value: JSON.stringify([validItem]) }
    });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    const importButton = await screen.findByRole('button', { name: '导入通过的句子' });
    const sentencesKey = ['admin', 'sentences', { page: 1 }] as const;
    const overviewKey = ['admin', 'overview'] as const;
    const auditKey = ['audit-logs', { page: 1, size: 20 }] as const;
    client.setQueryData(sentencesKey, []);
    client.setQueryData(overviewKey, {});
    client.setQueryData(auditKey, { items: [] });
    const banksBefore = configsByUrl('/admin/banks').length;
    const batchesBefore = configsByUrl('/admin/uploads').length;

    fireEvent.click(importButton);

    await waitFor(() => {
      expect(importButton).toBeDisabled();
    });
    const importConfigs = configsByUrl('/admin/generation/import');
    expect(importConfigs).toHaveLength(1);
    expect(importConfigs[0]).toMatchObject({
      data: { bankId: '4', items: [validItem], reason: 'AI 生成导入' },
      method: 'POST',
      url: '/admin/generation/import'
    });
    expect(importButton).toHaveClass('ant-btn-loading');

    await act(async () => {
      resolveImport(committedBatch);
    });

    await waitFor(() => {
      expect(showSuccessMessage).toHaveBeenCalledWith('已导入 1 句到「旅行英语」，切过去就能练');
      expect(screen.getByLabelText('粘贴 JSON')).toHaveValue('');
      expect(screen.queryByRole('button', { name: /导入通过的句子/ })).not.toBeInTheDocument();
    });
    expect(client.getQueryState(sentencesKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(overviewKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(auditKey)?.isInvalidated).toBe(true);
    await waitFor(() => {
      expect(configsByUrl('/admin/banks').length).toBeGreaterThan(banksBefore);
      expect(configsByUrl('/admin/uploads').length).toBeGreaterThan(batchesBefore);
    });
  });

  it('[AC-6] 导入失败时保留粘贴与校验结果并展示后端 message', async () => {
    installRequestMock({
      importHandler: () => Promise.reject(backendError('第 1 行指纹重复'))
    });
    renderPage();
    await screen.findByText('官方四级');
    const raw = JSON.stringify([validItem]);
    fireEvent.change(screen.getByLabelText('粘贴 JSON'), { target: { value: raw } });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    const importButton = await screen.findByRole('button', { name: '导入通过的句子' });

    fireEvent.click(importButton);

    await waitFor(() => expect(showErrorMessage).toHaveBeenCalledWith('第 1 行指纹重复'));
    expect(screen.getByLabelText('粘贴 JSON')).toHaveValue(raw);
    expect(screen.getByText(validItem.zh)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导入通过的句子' })).toBeEnabled();
  });

  it('[AC-6] 无可用题库时导入按钮禁用', async () => {
    installRequestMock({ banks: () => banksPage([]) });
    renderPage();
    expect(await screen.findByText('暂无可导入题库')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('粘贴 JSON'), {
      target: { value: JSON.stringify([validItem]) }
    });
    fireEvent.click(screen.getByRole('button', { name: '校验并预览' }));
    expect(await screen.findByText('解析 1 行 · 1 行通过')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导入通过的句子' })).toBeDisabled();
  });

  it('[AC-6] 题库加载中不阻塞 Prompt 区域', async () => {
    let resolveBanks!: (page: BankPage) => void;
    const banksPromise = new Promise<BankPage>(resolve => {
      resolveBanks = resolve;
    });
    installRequestMock({ banks: () => banksPromise });
    renderPage();

    expect(screen.getByText('出题需求')).toBeInTheDocument();
    expect(screen.getByText('Prompt 预览')).toBeInTheDocument();
    expect(screen.getByText('正在载入题库…')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /生成\s*Prompt/ }));
    expect((screen.getByLabelText('Prompt 预览') as HTMLTextAreaElement).value).toContain(
      '通用中译英练习'
    );

    await act(async () => {
      resolveBanks(banksPage());
    });
    expect(await screen.findByText('官方四级')).toBeInTheDocument();
  });

  it('[AC-6] 题库加载失败展示错误与重试且不阻塞 Prompt 区域', async () => {
    let attempts = 0;
    installRequestMock({
      banks: () => {
        attempts += 1;
        if (attempts === 1) {
          return Promise.reject(new Error('题库服务异常'));
        }
        return banksPage();
      }
    });
    renderPage();

    expect(await screen.findByText('题库加载失败')).toBeInTheDocument();
    expect(screen.getByText('题库服务异常')).toBeInTheDocument();
    expect(screen.getByText('出题需求')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /生成\s*Prompt/ }));
    expect((screen.getByLabelText('Prompt 预览') as HTMLTextAreaElement).value).toContain(
      '通用中译英练习'
    );

    const alert = screen.getByText('题库加载失败').closest('.ant-alert') as HTMLElement;
    fireEvent.click(within(alert).getByRole('button', { name: /^重\s*试$/ }));
    expect(await screen.findByText('官方四级')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it('[AC-6] 最近导入列表展示批次、句数、相对时间与状态标签，仅已提交可回滚', async () => {
    const batches = [
      makeBatch({
        bankId: '1',
        batchId: 'BATCH01-rest',
        createdAt: new Date().toISOString(),
        importedRows: 5,
        status: 'COMMITTED',
        validRows: 5
      }),
      makeBatch({
        bankId: '4',
        batchId: 'BATCH02-rest',
        createdAt: new Date(Date.now() - 86_400_000).toISOString(),
        importedRows: 2,
        originalFilename: 'extra.json',
        status: 'ROLLED_BACK',
        validRows: 2
      })
    ];
    installRequestMock({ batches: () => batchesPage(batches) });
    renderPage();

    expect(await screen.findByText(/BATCH01- · 官方四级/)).toBeInTheDocument();
    expect(screen.getByText(/BATCH02- · 旅行英语/)).toBeInTheDocument();
    expect(screen.getByText('extra.json')).toBeInTheDocument();
    expect(screen.getByText('5 句')).toBeInTheDocument();
    expect(screen.getByText('2 句')).toBeInTheDocument();
    expect(screen.getByText('今天')).toBeInTheDocument();
    expect(screen.getByText('昨天')).toBeInTheDocument();
    expect(screen.getByText('已提交').closest('.ant-tag')).toHaveClass('ant-tag-success');
    expect(screen.getByText('已回滚').closest('.ant-tag')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^回\s*滚$/ })).toHaveLength(1);
  });

  it('[AC-6] 回滚批次校验必填原因、支持取消，确认后提交并刷新列表', async () => {
    const committed = makeBatch({
      bankId: '1',
      batchId: 'BATCH01-rest',
      importedRows: 5,
      status: 'COMMITTED',
      validRows: 5
    });
    const rolledBack = makeBatch({
      bankId: '1',
      batchId: 'BATCH01-rest',
      importedRows: 5,
      status: 'ROLLED_BACK',
      validRows: 5
    });
    let batchesCalls = 0;
    installRequestMock({
      batches: () => {
        batchesCalls += 1;
        return batchesPage([batchesCalls === 1 ? committed : rolledBack]);
      },
      rollbackHandler: () => rolledBack
    });
    const { client } = renderPage();
    await screen.findByText(/BATCH01- · 官方四级/);
    const batchesBefore = configsByUrl('/admin/uploads').length;

    fireEvent.click(screen.getByRole('button', { name: /^回\s*滚$/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('回滚导入批次')).toBeInTheDocument();
    expect(within(dialog).getByText(/BATCH01-.*5 句/)).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: '内容有误' })).toBeChecked();

    fireEvent.click(within(dialog).getByRole('button', { name: /^取\s*消$/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(configsFor(config => config.url?.endsWith('/rollback') ?? false)).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /^回\s*滚$/ }));
    const secondDialog = await screen.findByRole('dialog');
    fireEvent.click(within(secondDialog).getByRole('radio', { name: '其他' }));
    const confirmButton = within(secondDialog).getByRole('button', { name: /^确\s*认$/ });
    expect(confirmButton).toBeDisabled();
    fireEvent.change(within(secondDialog).getByLabelText('自定义原因'), {
      target: { value: '手动回滚原因' }
    });
    expect(confirmButton).toBeEnabled();

    const sentencesKey = ['admin', 'sentences', { page: 1 }] as const;
    client.setQueryData(sentencesKey, []);
    fireEvent.click(confirmButton);

    await waitFor(() =>
      expect(showSuccessMessage).toHaveBeenCalledWith('已回滚，导入的句子进入回收站')
    );
    const rollbackConfigs = configsFor(config => config.url?.endsWith('/rollback') ?? false);
    expect(rollbackConfigs).toHaveLength(1);
    expect(rollbackConfigs[0]).toMatchObject({
      data: { reason: '手动回滚原因' },
      method: 'POST',
      url: '/admin/uploads/BATCH01-rest/rollback'
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('已回滚')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^回\s*滚$/ })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(configsByUrl('/admin/uploads').length).toBeGreaterThan(batchesBefore)
    );
    expect(client.getQueryState(sentencesKey)?.isInvalidated).toBe(true);
  });

  it('[AC-6] 回滚失败透出后端 message 并保留原因弹窗', async () => {
    const committed = makeBatch({
      batchId: 'BATCH01-rest',
      importedRows: 5,
      status: 'COMMITTED',
      validRows: 5
    });
    installRequestMock({
      batches: () => batchesPage([committed]),
      rollbackHandler: () => Promise.reject(backendError('批次状态不允许回滚'))
    });
    renderPage();
    await screen.findByText(/BATCH01- · 官方四级/);

    fireEvent.click(screen.getByRole('button', { name: /^回\s*滚$/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^确\s*认$/ }));

    await waitFor(() => expect(showErrorMessage).toHaveBeenCalledWith('批次状态不允许回滚'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('[AC-6] 最近导入加载中显示载入提示', () => {
    installRequestMock({ batches: () => new Promise(() => {}) });
    renderPage();

    expect(screen.getByText('正在载入批次…')).toBeInTheDocument();
  });

  it('[AC-6] 最近导入空态显示说明文案', async () => {
    installRequestMock({ batches: () => batchesPage([]) });
    renderPage();

    expect(await screen.findByText(/还没有文件导入批次/)).toBeInTheDocument();
  });

  it('[AC-6] 最近导入加载失败展示错误并可重试', async () => {
    let attempts = 0;
    installRequestMock({
      batches: () => {
        attempts += 1;
        if (attempts === 1) {
          return Promise.reject(new Error('批次服务不可用'));
        }
        return batchesPage([makeBatch({ batchId: 'BATCH09-rest', status: 'COMMITTED' })]);
      }
    });
    renderPage();

    expect(await screen.findByText('最近导入加载失败')).toBeInTheDocument();
    expect(screen.getByText('批次服务不可用')).toBeInTheDocument();
    const alert = screen.getByText('最近导入加载失败').closest('.ant-alert') as HTMLElement;
    fireEvent.click(within(alert).getByRole('button', { name: /^重\s*试$/ }));

    expect(await screen.findByText(/BATCH09-/)).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it('[AC-6] 示例生成明确标注不调用模型，计时后填入样本并自动校验', async () => {
    installRequestMock();
    renderPage();
    await screen.findByText('官方四级');

    expect(screen.getByText('演示标注：示例，不调用模型')).toBeInTheDocument();
    expect(screen.getByText(/DeepSeek · deepseek-chat/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '用当前模型生成' })).toBeInTheDocument();

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: '用当前模型生成' }));
      expect(showInfoMessage).toHaveBeenCalledWith(expect.stringContaining('示例，不调用真实模型'));
      expect(showInfoMessage).toHaveBeenCalledWith(
        expect.stringContaining('DeepSeek · deepseek-chat')
      );
      expect(screen.getByLabelText('粘贴 JSON')).toHaveValue('');

      act(() => {
        vi.advanceTimersByTime(900);
      });

      expect((screen.getByLabelText('粘贴 JSON') as HTMLTextAreaElement).value).toContain(
        '随着人们生活水平的提高，越来越多的人开始关注健康。'
      );
      expect(screen.getByText('解析 3 行 · 3 行通过')).toBeInTheDocument();
      expect(screen.getByText('3 行通过')).toBeInTheDocument();
      expect(showInfoMessage).toHaveBeenCalledWith('已填入 3 句示例，请校验后导入');
      expect(configsByUrl('/admin/generation/import')).toHaveLength(0);
      expect(configsByUrl('/admin/banks')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('[AC-6] 示例生成定时器在卸载时清理，不再触发后续提示', async () => {
    installRequestMock();
    const { unmount } = renderPage();
    await screen.findByText('官方四级');

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: '用当前模型生成' }));
      expect(showInfoMessage).toHaveBeenCalledTimes(1);
      unmount();
      act(() => {
        vi.advanceTimersByTime(900);
      });
      expect(showInfoMessage).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
