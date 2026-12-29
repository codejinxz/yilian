import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
  showWarningMessage
} from '@/config';
import BanksPage from '@/features/banks/banks-page';
import type {
  BankSentence,
  BankView,
  ImportBatchView,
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
const mockedShowInfo = vi.mocked(showInfoMessage);
const mockedShowSuccess = vi.mocked(showSuccessMessage);
const mockedShowWarning = vi.mocked(showWarningMessage);

interface CapturedRequest {
  data?: unknown;
  method?: string;
  params?: Record<string, unknown>;
  url?: string;
}

interface MockApiOptions {
  banks?: BankView[];
  bankSentences?: BankSentence[];
  batches?: ImportBatchView[];
  override?: (config: CapturedRequest) => unknown | Promise<unknown> | undefined;
}

function bankRow(overrides: Partial<BankView> = {}): BankView {
  return {
    description: '商务邮件',
    id: '2',
    name: '自建库',
    ownerId: null,
    sentenceCount: 5,
    status: 'PUBLISHED',
    version: 1,
    visibility: 'PRIVATE',
    ...overrides
  };
}

function bankSentenceRow(overrides: Partial<BankSentence> = {}): BankSentence {
  return {
    blank: [1],
    chunks: [],
    deleted: false,
    id: 's1',
    level: 'CET4',
    note: null,
    questionVersion: 1,
    ref: 'He attaches importance to environmental protection.',
    sentenceVersionId: 'sv1',
    status: 'PUBLISHED',
    tags: ['环境'],
    version: 1,
    zh: '他越来越重视环境保护。',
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

function mainBankListCalls(): CapturedRequest[] {
  return callsTo('/admin/banks').filter(call => {
    const size = call.params?.size;
    return size === 10 || size === 20 || size === 50;
  });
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
      const params = captured.params ?? {};
      return pageOf(options.banks ?? [], {
        page: (params.page as number | undefined) ?? 1,
        size: (params.size as number | undefined) ?? 10
      });
    }
    if (/^\/admin\/banks\/[^/]+\/sentences$/u.test(url) && method === 'GET') {
      return pageOf(options.bankSentences ?? [], { page: 1, size: 20 });
    }
    if (url === '/admin/uploads' && method === 'GET') {
      return pageOf(options.batches ?? [], { page: 1, size: 5 });
    }
    throw new Error(`unexpected request: ${method} ${url}`);
  });
}

function neverResolves<T>(): Promise<T> {
  return new Promise<T>(() => {
    // 故意保持挂起，模拟请求在用例断言前不返回
  });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } }
  });
  const view = render(
    <QueryClientProvider client={client}>
      <BanksPage />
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

function findDialogWithText(text: string | RegExp): HTMLElement {
  const dialog = screen.getAllByRole('dialog').find(node => within(node).queryByText(text));
  if (!dialog) {
    throw new Error(`未找到包含 ${String(text)} 的弹窗`);
  }
  return dialog;
}

function findBankRow(name: string): HTMLElement {
  const cell = screen.getAllByText(name).find(node => node.closest('tr'));
  const row = cell?.closest('tr');
  if (!row) {
    throw new Error(`未找到题库行：${name}`);
  }
  return row;
}

describe('题库页', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    mockedShowError.mockReset();
    mockedShowInfo.mockReset();
    mockedShowSuccess.mockReset();
    mockedShowWarning.mockReset();
  });

  it('[AC-4] 首屏加载题库列表并展示名称、说明、句数、可见性、状态与已回收标注', async () => {
    mockApi({
      banks: [
        bankRow({ description: '商务邮件', id: '2', name: '自建库', sentenceCount: 5 }),
        bankRow({
          description: null,
          id: '3',
          name: '回收站库',
          sentenceCount: 0,
          status: 'RECYCLED',
          visibility: 'PUBLIC'
        })
      ]
    });
    renderPage();

    expect(await screen.findByText('回收站库')).toBeInTheDocument();
    expect(screen.getAllByText('自建库').length).toBeGreaterThan(0);
    expect(screen.getByText('商务邮件')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('私有')).toBeInTheDocument();
    expect(screen.getByText('公开')).toBeInTheDocument();
    expect(screen.getByText('已发布')).toBeInTheDocument();
    expect(screen.getByText('回收站')).toBeInTheDocument();
    expect(screen.getByText('已回收')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^管\s*理$/u })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^查\s*看$/u })).toBeInTheDocument();

    expect(mainBankListCalls().some(call => call.params?.page === 1 && call.params?.size === 10)).toBe(
      true
    );
  });

  it('[AC-4] 分页与改页大小回到第 1 页', async () => {
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/banks' && (config.method ?? 'GET') === 'GET') {
          const size = (config.params?.size as number | undefined) ?? 10;
          if (size === 100) {
            return pageOf([bankRow()], { page: 1, size: 100 });
          }
          const page = (config.params?.page as number | undefined) ?? 1;
          return pageOf([bankRow({ id: `b${page}`, name: `第 ${page} 页题库` })], {
            page,
            size,
            total: 50
          });
        }
        return undefined;
      }
    });
    renderPage();

    expect(await screen.findByText('第 1 页题库')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(mainBankListCalls().at(-1)?.params).toEqual({ page: 2, size: 10 });
    });
    expect(await screen.findByText('第 2 页题库')).toBeInTheDocument();

    const sizeCombobox = await waitFor(() => {
      const node = document.querySelector('.ant-pagination-options input[role="combobox"]');
      if (!node) {
        throw new Error('页大小选择器尚未渲染');
      }
      return node;
    });
    fireEvent.mouseDown(sizeCombobox);
    fireEvent.click(
      await screen.findByText(/^20\s*(?:\/\s*page|条\/页)$/u, {
        selector: '.ant-select-item-option-content'
      })
    );

    await waitFor(() => {
      expect(mainBankListCalls().at(-1)?.params).toEqual({ page: 1, size: 20 });
    });
    expect(await screen.findByText('第 1 页题库')).toBeInTheDocument();
  });

  it('[AC-4] 新建题库校验必填与说明长度，成功后 POST 并关闭弹窗刷新列表', async () => {
    const createBodies: unknown[] = [];
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/banks' && config.method === 'POST') {
          createBodies.push(config.data);
          return bankRow({ description: '说明文字', name: '测试库', visibility: 'PUBLIC' });
        }
        return undefined;
      }
    });
    renderPage();

    expect(await screen.findAllByText('自建库')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^新\s*建$/u }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: /^创\s*建$/u }));
    expect(await within(dialog).findByText('请填写题库名称')).toBeInTheDocument();
    expect(createBodies).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('题库名称'), { target: { value: ' 测试库 ' } });
    fireEvent.change(within(dialog).getByLabelText('题库说明'), {
      target: { value: 'x'.repeat(501) }
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /^创\s*建$/u }));
    expect(await within(dialog).findByText('说明最多 500 个字符')).toBeInTheDocument();
    expect(createBodies).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('题库说明'), {
      target: { value: '  说明文字  ' }
    });
    await chooseOption(within(dialog).getByRole('combobox', { name: '可见性' }), '公开');
    fireEvent.click(within(dialog).getByRole('button', { name: /^创\s*建$/u }));

    await waitFor(() => {
      expect(createBodies[0]).toEqual({
        description: '说明文字',
        name: '测试库',
        visibility: 'PUBLIC'
      });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已创建「测试库」');
    await waitFor(() => {
      expect(screen.queryByLabelText('题库名称')).not.toBeInTheDocument();
    });
    expect(mainBankListCalls().length).toBeGreaterThanOrEqual(2);
  });

  it('[AC-4] 编辑题库预填并清空说明时 PATCH 发送空串而非 null', async () => {
    const patchBodies: unknown[] = [];
    mockApi({
      banks: [bankRow({ description: '旧说明', id: '2', name: '自建库' })],
      override: config => {
        if (config.url === '/admin/banks/2' && config.method === 'PATCH') {
          const body = config.data as { description: string; name: string };
          patchBodies.push(body);
          return bankRow({ description: '', name: body.name });
        }
        return undefined;
      }
    });
    renderPage();

    expect(await screen.findAllByText('自建库')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^管\s*理$/u }));
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(within(drawer).getByRole('button', { name: /^编\s*辑$/u }));

    const nameInput = await screen.findByLabelText('题库名称');
    const dialog = nameInput.closest('[role="dialog"]') as HTMLElement | null;
    if (!dialog) {
      throw new Error('编辑题库弹窗未渲染');
    }
    expect(nameInput).toHaveValue('自建库');
    expect(within(dialog).getByLabelText('题库说明')).toHaveValue('旧说明');

    fireEvent.change(nameInput, { target: { value: '新名字' } });
    fireEvent.change(within(dialog).getByLabelText('题库说明'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() => {
      expect(patchBodies[0]).toEqual({
        description: '',
        name: '新名字',
        visibility: 'PRIVATE'
      });
    });
    expect(Object.hasOwn(patchBodies[0] as object, 'description')).toBe(true);
    expect((patchBodies[0] as { description: unknown }).description).toBe('');
    expect(mockedShowSuccess).toHaveBeenCalledWith('已保存「新名字」');
    await waitFor(() => {
      expect(screen.queryByLabelText('题库名称')).not.toBeInTheDocument();
    });
  });

  it('[AC-4] 编辑题库接口失败保留弹窗与输入并提示错误', async () => {
    mockApi({
      banks: [bankRow({ description: '旧说明', id: '2', name: '自建库' })],
      override: config => {
        if (config.url === '/admin/banks/2' && config.method === 'PATCH') {
          throw new Error('保存冲突');
        }
        return undefined;
      }
    });
    renderPage();

    expect(await screen.findAllByText('自建库')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^管\s*理$/u }));
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(within(drawer).getByRole('button', { name: /^编\s*辑$/u }));

    const nameInput = await screen.findByLabelText('题库名称');
    fireEvent.change(nameInput, { target: { value: '改过的名字' } });
    const dialog = nameInput.closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() => {
      expect(mockedShowError).toHaveBeenCalledWith('保存冲突');
    });
    expect(screen.getByLabelText('题库名称')).toHaveValue('改过的名字');
  });

  it('[AC-4] 抽屉展示题库字段与题目列表，编辑题目复用共享弹窗并刷新抽屉', async () => {
    let sentences = [
      bankSentenceRow({ id: 's1', zh: '他越来越重视环境保护。' }),
      bankSentenceRow({ id: 's2', ref: 'A recycled sentence.', status: 'RECYCLED', zh: '已回收的句子。' })
    ];
    const sentencePatchBodies: unknown[] = [];
    mockApi({
      bankSentences: sentences,
      banks: [bankRow({ description: '说明文字', id: '2', name: '自建库', sentenceCount: 2 })],
      override: config => {
        if (/^\/admin\/banks\/2\/sentences$/u.test(config.url ?? '') && (config.method ?? 'GET') === 'GET') {
          return pageOf(sentences, { page: 1, size: 20 });
        }
        if (config.url === '/admin/sentences/s1' && config.method === 'PATCH') {
          const body = config.data as Record<string, unknown>;
          sentencePatchBodies.push(body);
          const updated = bankSentenceRow({
            id: 's1',
            level: body.level as string,
            note: body.note as string,
            status: body.status as BankSentence['status'],
            tags: body.tags as string[],
            zh: body.zh as string
          });
          sentences = [updated, sentences[1] as BankSentence];
          return { ...updated, bankId: '2' };
        }
        return undefined;
      }
    });
    renderPage();

    expect(await screen.findAllByText('自建库')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^管\s*理$/u }));
    const drawer = await screen.findByRole('dialog');

    expect(within(drawer).getByText('说明：说明文字')).toBeInTheDocument();
    expect(within(drawer).getByText('句数：2')).toBeInTheDocument();
    expect(within(drawer).getByText('题库 ID：2')).toBeInTheDocument();
    expect(within(drawer).getByText('私有')).toBeInTheDocument();
    expect(within(drawer).getByText('已发布')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: '在这个题库练习' })).toBeDisabled();

    expect(await within(drawer).findByText('他越来越重视环境保护。')).toBeInTheDocument();
    expect(within(drawer).getByText('已回收的句子。')).toBeInTheDocument();
    const sentenceListCall = callsTo('/admin/banks/2/sentences').at(-1);
    expect(sentenceListCall?.params).toEqual({ page: 1, size: 20 });

    const normalSentence = within(drawer).getByText('他越来越重视环境保护。');
    const normalRow = normalSentence.closest('div.flex') as HTMLElement | null;
    if (!normalRow) {
      throw new Error('题目行容器未渲染');
    }
    expect(within(normalRow).getByRole('button', { name: /^编\s*辑$/u })).toBeInTheDocument();
    const recycledSentence = within(drawer).getByText('已回收的句子。');
    const recycledRow = recycledSentence.closest('div.flex') as HTMLElement | null;
    if (!recycledRow) {
      throw new Error('回收站题目行容器未渲染');
    }
    expect(within(recycledRow).queryByRole('button', { name: /^编\s*辑$/u })).toBeNull();

    fireEvent.click(within(normalRow).getByRole('button', { name: /^编\s*辑$/u }));
    const zhInput = await screen.findByLabelText('中文原句');
    expect(zhInput).toHaveValue('他越来越重视环境保护。');
    const editDialog = zhInput.closest('[role="dialog"]') as HTMLElement;
    expect(within(editDialog).getByText(/参考译文与语块只读/u)).toBeInTheDocument();

    fireEvent.change(zhInput, { target: { value: '更新后的中文句子。' } });
    fireEvent.click(within(editDialog).getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() => {
      expect(sentencePatchBodies[0]).toMatchObject({
        bankId: '2',
        reason: '编辑题目',
        zh: '更新后的中文句子。'
      });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已保存');
    await waitFor(() => {
      expect(screen.queryByLabelText('中文原句')).not.toBeInTheDocument();
    });
    expect(await within(screen.getByRole('dialog')).findByText('更新后的中文句子。')).toBeInTheDocument();
    expect(callsTo('/admin/banks/2/sentences').length).toBeGreaterThanOrEqual(2);
  });

  it('[AC-4] 抽屉题目列表加载态与空态', async () => {
    mockApi({ banks: [bankRow()] });
    const first = renderPage();
    expect(await screen.findAllByText('自建库')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^管\s*理$/u }));
    // 默认 mock 立即返回空列表：验证空态
    expect(await screen.findByText('这个题库还没有句子。')).toBeInTheDocument();
    first.unmount();

    mockedRequest.mockReset();
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (/^\/admin\/banks\/2\/sentences$/u.test(config.url ?? '')) {
          return neverResolves();
        }
        return undefined;
      }
    });
    renderPage();
    await screen.findAllByText('自建库');
    fireEvent.click(screen.getByRole('button', { name: /^管\s*理$/u }));
    expect(await screen.findByText('正在载入题目…')).toBeInTheDocument();
  });

  it('[AC-4] 抽屉题目加载失败展示错误并可重试恢复空态', async () => {
    let sentenceCalls = 0;
    mockApi({
      banks: [bankRow()],
      bankSentences: [],
      override: config => {
        if (/^\/admin\/banks\/2\/sentences$/u.test(config.url ?? '')) {
          sentenceCalls += 1;
          if (sentenceCalls === 1) {
            throw new Error('题目服务异常');
          }
          return pageOf([], { page: 1, size: 20 });
        }
        return undefined;
      }
    });
    renderPage();

    expect(await screen.findAllByText('自建库')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^管\s*理$/u }));
    expect(await screen.findByText('题目加载失败')).toBeInTheDocument();
    expect(screen.getByText('题目服务异常')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^重\s*试$/u }));
    expect(await screen.findByText('这个题库还没有句子。')).toBeInTheDocument();
    expect(sentenceCalls).toBe(2);
  });

  it('[AC-4] 停用与恢复题库走原因弹窗，取消不发请求，成功后关闭抽屉并失效查询', async () => {
    const patchBodies: Array<{ body: unknown; url: string }> = [];
    mockApi({
      banks: [
        bankRow({ id: '2', name: '自建库', status: 'PUBLISHED' }),
        bankRow({ description: '另一个库', id: '4', name: '停用库', status: 'DISABLED' })
      ],
      override: config => {
        if (config.url === '/admin/banks/2' && config.method === 'PATCH') {
          patchBodies.push({ body: config.data, url: config.url });
          return bankRow({ id: '2', name: '自建库', status: 'DISABLED' });
        }
        if (config.url === '/admin/banks/4' && config.method === 'PATCH') {
          patchBodies.push({ body: config.data, url: config.url });
          return bankRow({ description: '另一个库', id: '4', name: '停用库', status: 'PUBLISHED' });
        }
        return undefined;
      }
    });
    const { client } = renderPage();
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');

    expect(await screen.findAllByText('自建库')).not.toHaveLength(0);
    const bankRowElement = findBankRow('自建库');
    fireEvent.click(within(bankRowElement).getByRole('button', { name: /^管\s*理$/u }));
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(within(drawer).getByRole('button', { name: /^停\s*用$/u }));

    const cancelDialog = await waitFor(() => findDialogWithText('停用题库'));
    fireEvent.click(within(cancelDialog).getByRole('button', { name: /^取\s*消$/u }));
    expect(patchBodies).toHaveLength(0);
    await waitFor(() => {
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
    });

    fireEvent.click(within(drawer).getByRole('button', { name: /^停\s*用$/u }));
    const stopDialog = await waitFor(() => findDialogWithText('停用题库'));
    fireEvent.click(within(stopDialog).getByRole('button', { name: /^确\s*认$/u }));

    await waitFor(() => {
      expect(patchBodies[0]).toEqual({
        body: { reason: '不再使用', status: 'DISABLED' },
        url: '/admin/banks/2'
      });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已停用「自建库」');
    await waitFor(() => {
      expect(screen.queryByText('官方题库不可停用、不可删除。')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'banks'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'sentences'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'overview'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['audit-logs'] });
    });

    const disabledBankRow = findBankRow('停用库');
    fireEvent.click(within(disabledBankRow).getByRole('button', { name: /^管\s*理$/u }));
    const restoreDrawer = await screen.findByRole('dialog');
    fireEvent.click(within(restoreDrawer).getByRole('button', { name: /^恢\s*复$/u }));
    const restoreDialog = await waitFor(() => findDialogWithText('恢复题库'));
    fireEvent.click(within(restoreDialog).getByRole('button', { name: /^确\s*认$/u }));

    await waitFor(() => {
      expect(patchBodies[1]).toEqual({
        body: { reason: '不再使用', status: 'PUBLISHED' },
        url: '/admin/banks/4'
      });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已恢复「停用库」');
  });

  it('[AC-4] 删除题库走原因弹窗并发送 DELETE body，成功后关闭抽屉', async () => {
    const deleteBodies: unknown[] = [];
    mockApi({
      banks: [bankRow({ id: '2', name: '自建库' })],
      override: config => {
        if (config.url === '/admin/banks/2' && config.method === 'DELETE') {
          deleteBodies.push(config.data);
          return null;
        }
        return undefined;
      }
    });
    renderPage();

    expect(await screen.findAllByText('自建库')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^管\s*理$/u }));
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(within(drawer).getByRole('button', { name: /^删\s*除$/u }));
    const deleteDialog = await waitFor(() => findDialogWithText('删除题库'));
    fireEvent.click(within(deleteDialog).getByRole('radio', { name: '其他' }));
    const confirmButton = within(deleteDialog).getByRole('button', { name: /^确\s*认$/u });
    expect(confirmButton).toBeDisabled();
    fireEvent.change(within(deleteDialog).getByLabelText('自定义原因'), {
      target: { value: '重复库' }
    });
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(deleteBodies[0]).toEqual({ reason: '重复库' });
    });
    expect(callsTo('/admin/banks/2', 'DELETE')).toHaveLength(1);
    expect(mockedShowSuccess).toHaveBeenCalledWith('已删除（可从服务端回收）');
    await waitFor(() => {
      expect(screen.queryByText('官方题库不可停用、不可删除。')).not.toBeInTheDocument();
    });
  });

  it('[AC-4] 官方题库 id 为 1 时停用与删除按钮禁用并展示保护提示', async () => {
    mockApi({
      banks: [bankRow({ id: '1', name: '官方题库', status: 'PUBLISHED', visibility: 'PUBLIC' })]
    });
    renderPage();

    expect(await screen.findByText('官方题库')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^查\s*看$/u }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('官方题库不可停用、不可删除。')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: /^停\s*用$/u })).toBeDisabled();
    expect(within(drawer).getByRole('button', { name: /^删\s*除$/u })).toBeDisabled();
    expect(callsTo('/admin/banks/1', 'PATCH')).toHaveLength(0);
    expect(callsTo('/admin/banks/1', 'DELETE')).toHaveLength(0);
  });

  it('[AC-4] 抽屉保存选中 Bank 对象，列表刷新后抽屉仍保持', async () => {
    let mainListCalls = 0;
    let sentences = [bankSentenceRow({ id: 's1', zh: '他越来越重视环境保护。' })];
    mockApi({
      banks: [bankRow({ id: '2', name: '自建库' })],
      override: config => {
        if (config.url === '/admin/banks' && (config.method ?? 'GET') === 'GET') {
          const size = (config.params?.size as number | undefined) ?? 10;
          if (size === 100) {
            return pageOf([bankRow({ id: '2', name: '自建库' })], { page: 1, size: 100 });
          }
          mainListCalls += 1;
          if (mainListCalls === 1) {
            return pageOf([bankRow({ id: '2', name: '自建库' })], { page: 1, size: 10 });
          }
          return pageOf([], { page: 1, size: 10 });
        }
        if (/^\/admin\/banks\/2\/sentences$/u.test(config.url ?? '')) {
          return pageOf(sentences, { page: 1, size: 20 });
        }
        if (config.url === '/admin/sentences/s1' && config.method === 'PATCH') {
          const body = config.data as { zh: string };
          const updated = bankSentenceRow({ id: 's1', zh: body.zh });
          sentences = [updated];
          return { ...updated, bankId: '2' };
        }
        return undefined;
      }
    });
    renderPage();

    expect(await screen.findAllByText('自建库')).not.toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^管\s*理$/u }));
    const drawer = await screen.findByRole('dialog');
    const sentenceText = await within(drawer).findByText('他越来越重视环境保护。');
    const sentenceRowElement = sentenceText.closest('div.flex') as HTMLElement | null;
    if (!sentenceRowElement) {
      throw new Error('题目行容器未渲染');
    }
    fireEvent.click(within(sentenceRowElement).getByRole('button', { name: /^编\s*辑$/u }));
    const zhInput = await screen.findByLabelText('中文原句');
    fireEvent.change(zhInput, { target: { value: '抽屉保持后的新句子。' } });
    const editDialog = zhInput.closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(editDialog).getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() => {
      expect(screen.queryByLabelText('中文原句')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(mainListCalls).toBeGreaterThanOrEqual(2);
    });
    const stillDrawer = screen.getByRole('dialog');
    expect(within(stillDrawer).getByText('自建库')).toBeInTheDocument();
    expect(within(stillDrawer).getByText('题库 ID：2')).toBeInTheDocument();
    expect(await within(stillDrawer).findByText('抽屉保持后的新句子。')).toBeInTheDocument();
  });

  it('[AC-4] 难度配置本地演示增删并标注刷新后恢复，不影响接口', async () => {
    mockApi({ banks: [] });
    renderPage();

    expect(await screen.findByText(/本地演示，刷新后恢复/u)).toBeInTheDocument();
    const callsBefore = calls().length;

    fireEvent.click(screen.getByRole('button', { name: /六级\s*×/u }));
    expect(screen.queryByRole('button', { name: /六级\s*×/u })).not.toBeInTheDocument();
    expect(mockedShowInfo).toHaveBeenCalledWith('已删除难度（本地演示，刷新后恢复）');

    fireEvent.click(screen.getByRole('button', { name: /^自建$/u }));
    expect(screen.getByRole('button', { name: /^自建$/u })).toBeInTheDocument();
    expect(mockedShowWarning).toHaveBeenCalledWith('「自建」是保留难度');

    fireEvent.change(screen.getByLabelText('新增难度'), { target: { value: 'GRE' } });
    fireEvent.click(screen.getByRole('button', { name: /^添\s*加$/u }));
    expect(screen.getByRole('button', { name: /GRE\s*×/u })).toBeInTheDocument();
    expect(mockedShowInfo).toHaveBeenCalledWith('已添加「GRE」（本地演示，刷新后恢复）');

    fireEvent.change(screen.getByLabelText('新增难度'), { target: { value: 'gre' } });
    fireEvent.click(screen.getByRole('button', { name: /^添\s*加$/u }));
    expect(mockedShowWarning).toHaveBeenCalledWith('这个难度已存在');
    expect(calls().length).toBe(callsBefore);
  });

  it('[AC-4] 题库列表空态展示', async () => {
    mockApi({ banks: [] });
    renderPage();

    expect(await screen.findByText('还没有题库，先新建一个。')).toBeInTheDocument();
  });

  it('[AC-4] 题库列表加载态显示 loading', async () => {
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/banks' && (config.params?.size ?? 10) === 10) {
          return neverResolves();
        }
        return undefined;
      }
    });
    renderPage();

    expect(await waitFor(() => document.querySelector('.ant-spin'))).not.toBeNull();
  });

  it('[AC-4] 题库列表加载失败展示错误并可重试恢复', async () => {
    let bankCalls = 0;
    mockApi({
      banks: [bankRow()],
      override: config => {
        if (config.url === '/admin/banks' && (config.params?.size ?? 10) === 10) {
          bankCalls += 1;
          if (bankCalls === 1) {
            throw new Error('题库服务异常');
          }
          return pageOf([bankRow()], { page: 1, size: 10 });
        }
        return undefined;
      }
    });
    renderPage();

    expect(await screen.findByText('题库加载失败')).toBeInTheDocument();
    expect(screen.getByText('题库服务异常')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^重\s*试$/u }));
    expect((await screen.findAllByText('自建库')).length).toBeGreaterThan(0);
    expect(bankCalls).toBe(2);
  });
});
