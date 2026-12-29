import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { showErrorMessage, showSuccessMessage } from '@/config';
import SentencesPage from '@/features/sentences/sentences-page';
import type {
  AdminSentence,
  BankView,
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
  url?: string;
}

function bankRow(overrides: Partial<BankView> = {}): BankView {
  return {
    description: '商务邮件',
    id: '2',
    name: '商务库',
    ownerId: null,
    sentenceCount: 5,
    status: 'PUBLISHED',
    version: 1,
    visibility: 'PRIVATE',
    ...overrides
  };
}

function sentenceRow(overrides: Partial<AdminSentence> = {}): AdminSentence {
  return {
    bankId: '2',
    blank: [1],
    chunks: [],
    deleted: false,
    id: 's1',
    level: 'CET4',
    note: null,
    questionVersion: 1,
    ref: 'He works hard.',
    sentenceVersionId: 'sv1',
    status: 'PUBLISHED',
    tags: ['时态'],
    version: 1,
    zh: '他工作很努力。',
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

function lastCall(url: string, method = 'GET'): CapturedRequest | undefined {
  return callsTo(url, method).at(-1);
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
      <SentencesPage />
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

function mockReadHandlers(banks: BankView[], sentences: AdminSentence[]) {
  mockedRequest.mockImplementation(async config => {
    const captured = config as unknown as CapturedRequest;
    const url = captured.url ?? '';
    const method = captured.method ?? 'GET';
    if (url === '/admin/banks' && method === 'GET') {
      return pageOf(banks, { size: (captured.params?.size as number | undefined) ?? 100 });
    }
    if (url === '/admin/sentences' && method === 'GET') {
      const page = (captured.params?.page as number | undefined) ?? 1;
      const size = (captured.params?.size as number | undefined) ?? 10;
      return pageOf(sentences, { page, size });
    }
    throw new Error(`unexpected request: ${method} ${url}`);
  });
}

describe('题目页', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    mockedShowError.mockReset();
    mockedShowSuccess.mockReset();
  });

  it('[AC-5] 首屏按空筛选加载题目并渲染题库、难度、标签与状态', async () => {
    mockReadHandlers([bankRow()], [sentenceRow()]);
    renderPage();

    expect(await screen.findByText('他工作很努力。')).toBeInTheDocument();
    expect(screen.getByText(/商务库 · 四级 · 时态/u)).toBeInTheDocument();
    expect(screen.getByText('已发布')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^编\s*辑$/u })).toBeInTheDocument();
    expect(screen.getByLabelText('选择 他工作很努力。')).toBeInTheDocument();
    expect(screen.getByText('共 1 句 · 已选 0 句')).toBeInTheDocument();

    expect(lastCall('/admin/banks')?.params).toEqual({ page: 1, size: 100 });
    expect(lastCall('/admin/sentences')?.params).toEqual({ page: 1, size: 10 });
  });

  it('[AC-5] 筛选条件按参数发出、空值不传并在查询后清空选中', async () => {
    mockReadHandlers(
      [bankRow({ id: '2', name: '商务库' }), bankRow({ id: '3', name: '日常库' })],
      [sentenceRow(), sentenceRow({ id: 's2', zh: '日常交流也很重要。' })]
    );
    renderPage();

    expect(await screen.findByText('他工作很努力。')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('选择 他工作很努力。'));
    expect(await screen.findByText('已选 1 句')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('搜索中文或译文'), { target: { value: '  work  ' } });
    await chooseOption(screen.getByRole('combobox', { name: '题库筛选' }), '日常库');
    await chooseOption(screen.getByRole('combobox', { name: '难度筛选' }), '六级');
    await chooseOption(screen.getByRole('combobox', { name: '状态筛选' }), '已停用');
    fireEvent.click(screen.getByRole('button', { name: /^查\s*询$/u }));

    await waitFor(() => {
      expect(lastCall('/admin/sentences')?.params).toEqual({
        bankId: '3',
        keyword: 'work',
        level: 'CET6',
        page: 1,
        size: 10,
        status: 'DISABLED'
      });
    });
    expect(screen.queryByRole('button', { name: /^停\s*用$/u })).not.toBeInTheDocument();
    expect(await screen.findByText('共 2 句 · 已选 0 句')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^重\s*置$/u }));
    await waitFor(() => {
      expect(lastCall('/admin/sentences')?.params).toEqual({ page: 1, size: 10 });
    });
    expect(screen.getByLabelText('搜索中文或译文')).toHaveValue('');
  });

  it('[AC-5] 分页与改页大小回到第 1 页', async () => {
    mockedRequest.mockImplementation(async config => {
      const captured = config as unknown as CapturedRequest;
      const url = captured.url ?? '';
      const method = captured.method ?? 'GET';
      if (url === '/admin/banks') {
        return pageOf([bankRow()], { size: 100 });
      }
      if (url === '/admin/sentences' && method === 'GET') {
        const page = (captured.params?.page as number | undefined) ?? 1;
        const size = (captured.params?.size as number | undefined) ?? 10;
        return pageOf([sentenceRow({ id: `s${page}`, zh: `第 ${page} 页题目。` })], {
          page,
          size,
          total: 50
        });
      }
      throw new Error(`unexpected request: ${method} ${url}`);
    });
    renderPage();

    expect(await screen.findByText('第 1 页题目。')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(lastCall('/admin/sentences')?.params).toEqual({ page: 2, size: 10 });
    });
    expect(await screen.findByText('第 2 页题目。')).toBeInTheDocument();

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
      expect(lastCall('/admin/sentences')?.params).toEqual({ page: 1, size: 20 });
    });
    expect(await screen.findByText('第 1 页题目。')).toBeInTheDocument();
  });

  it('[AC-5] 批量停用、启用与删除通过原因弹窗提交并清空选中', async () => {
    const sentences = [sentenceRow(), sentenceRow({ id: 's2', zh: '第二句题目。' })];
    const bulkBodies: unknown[] = [];
    mockedRequest.mockImplementation(async config => {
      const captured = config as unknown as CapturedRequest;
      const url = captured.url ?? '';
      const method = captured.method ?? 'GET';
      if (url === '/admin/banks') {
        return pageOf([bankRow()], { size: 100 });
      }
      if (url === '/admin/sentences' && method === 'GET') {
        return pageOf(sentences);
      }
      if (url === '/admin/sentences/bulk-status' && method === 'POST') {
        const body = captured.data as { ids: string[]; reason: string; status: string };
        bulkBodies.push(body);
        return { updated: body.ids.length };
      }
      throw new Error(`unexpected request: ${method} ${url}`);
    });
    renderPage();

    expect(await screen.findByText('他工作很努力。')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('选择 他工作很努力。'));
    fireEvent.click(screen.getByLabelText('选择 第二句题目。'));
    expect(await screen.findByText('已选 2 句')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^停\s*用$/u }));
    const stopDialog = await screen.findByRole('dialog');
    expect(within(stopDialog).getByText('批量停用题目')).toBeInTheDocument();
    fireEvent.click(within(stopDialog).getByRole('button', { name: /^确\s*认$/u }));
    await waitFor(() => {
      expect(bulkBodies[0]).toEqual({
        ids: ['s1', 's2'],
        reason: '内容有误',
        status: 'DISABLED'
      });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已处理 2 句');
    await waitFor(() => {
      expect(screen.queryByText('已选 2 句')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText('选择 他工作很努力。'));
    fireEvent.click(screen.getByLabelText('选择 第二句题目。'));
    fireEvent.click(screen.getByRole('button', { name: /^启\s*用$/u }));
    const enableDialog = await screen.findByRole('dialog');
    fireEvent.click(within(enableDialog).getByRole('button', { name: /^确\s*认$/u }));
    await waitFor(() => {
      expect(bulkBodies[1]).toEqual({
        ids: ['s1', 's2'],
        reason: '内容已修正',
        status: 'PUBLISHED'
      });
    });
    await waitFor(() => {
      expect(screen.queryByText('已选 2 句')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText('选择 他工作很努力。'));
    fireEvent.click(screen.getByLabelText('选择 第二句题目。'));
    fireEvent.click(screen.getByRole('button', { name: /^删\s*除$/u }));
    const deleteDialog = await screen.findByRole('dialog');
    expect(within(deleteDialog).getByText('批量删除题目')).toBeInTheDocument();
    fireEvent.click(within(deleteDialog).getByRole('radio', { name: '其他' }));
    const confirmButton = within(deleteDialog).getByRole('button', { name: /^确\s*认$/u });
    expect(confirmButton).toBeDisabled();
    fireEvent.change(within(deleteDialog).getByLabelText('自定义原因'), {
      target: { value: '批量清理' }
    });
    expect(confirmButton).not.toBeDisabled();
    fireEvent.click(confirmButton);
    await waitFor(() => {
      expect(bulkBodies[2]).toEqual({
        ids: ['s1', 's2'],
        reason: '批量清理',
        status: 'RECYCLED'
      });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已处理 2 句');
  });

  it('[AC-5] 批量移动到目标题库在选题库后弹原因框并提交', async () => {
    const moveBodies: unknown[] = [];
    mockedRequest.mockImplementation(async config => {
      const captured = config as unknown as CapturedRequest;
      const url = captured.url ?? '';
      const method = captured.method ?? 'GET';
      if (url === '/admin/banks') {
        return pageOf([bankRow({ id: '2', name: '商务库' }), bankRow({ id: '3', name: '日常库' })], {
          size: 100
        });
      }
      if (url === '/admin/sentences' && method === 'GET') {
        return pageOf([sentenceRow(), sentenceRow({ id: 's2', zh: '第二句题目。' })]);
      }
      if (url === '/admin/sentences/bulk-move' && method === 'POST') {
        moveBodies.push(captured.data);
        return { moved: 2 };
      }
      throw new Error(`unexpected request: ${method} ${url}`);
    });
    renderPage();

    expect(await screen.findByText('他工作很努力。')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('选择 他工作很努力。'));
    fireEvent.click(screen.getByLabelText('选择 第二句题目。'));
    await chooseOption(screen.getByRole('combobox', { name: '批量移动到' }), '日常库');

    const moveDialog = await screen.findByRole('dialog');
    expect(within(moveDialog).getByText('批量移动题目')).toBeInTheDocument();
    expect(within(moveDialog).getByText(/将把 2 句移动到「日常库」/u)).toBeInTheDocument();
    fireEvent.click(within(moveDialog).getByRole('button', { name: /^确\s*认$/u }));

    await waitFor(() => {
      expect(moveBodies[0]).toEqual({
        bankId: '3',
        ids: ['s1', 's2'],
        reason: '归类调整'
      });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已移动 2 句');
    expect(screen.queryByText('已选 2 句')).not.toBeInTheDocument();
  });

  it('[AC-5] 回收站行仅提供恢复，取消不发请求、确认后 PATCH 状态为 PUBLISHED 并失效查询', async () => {
    const patchBodies: unknown[] = [];
    mockedRequest.mockImplementation(async config => {
      const captured = config as unknown as CapturedRequest;
      const url = captured.url ?? '';
      const method = captured.method ?? 'GET';
      if (url === '/admin/banks') {
        return pageOf([bankRow()], { size: 100 });
      }
      if (url === '/admin/sentences' && method === 'GET') {
        return pageOf([
          sentenceRow(),
          sentenceRow({ id: 's2', status: 'RECYCLED', zh: '已回收题目。' })
        ]);
      }
      if (url === '/admin/sentences/s2/status' && method === 'PATCH') {
        patchBodies.push(captured.data);
        return sentenceRow({ id: 's2', status: 'PUBLISHED', zh: '已回收题目。' });
      }
      throw new Error(`unexpected request: ${method} ${url}`);
    });
    const { client } = renderPage();
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');

    expect(await screen.findByText('已回收题目。')).toBeInTheDocument();
    const recycledRow = screen.getByText('已回收题目。').closest('tr');
    if (!recycledRow) {
      throw new Error('回收站题目行未渲染');
    }
    expect(within(recycledRow).queryByRole('button', { name: /^编\s*辑$/u })).toBeNull();

    fireEvent.click(within(recycledRow).getByRole('button', { name: /^恢\s*复$/u }));
    const cancelDialog = await screen.findByRole('dialog');
    expect(within(cancelDialog).getByText('恢复题目')).toBeInTheDocument();
    fireEvent.click(within(cancelDialog).getByRole('button', { name: /^取\s*消$/u }));
    expect(patchBodies).toHaveLength(0);

    fireEvent.click(within(recycledRow).getByRole('button', { name: /^恢\s*复$/u }));
    const restoreDialog = await screen.findByRole('dialog');
    fireEvent.click(within(restoreDialog).getByRole('button', { name: /^确\s*认$/u }));

    await waitFor(() => {
      expect(patchBodies[0]).toEqual({ reason: '误删恢复', status: 'PUBLISHED' });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已恢复');
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'sentences'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'banks'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'overview'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['audit-logs'] });
    });
  });

  it('[AC-5] 行内编辑预填、只读提示、保存 PATCH body 与成功后关闭并刷新列表', async () => {
    let currentRows = [sentenceRow()];
    const patchBodies: unknown[] = [];
    mockedRequest.mockImplementation(async config => {
      const captured = config as unknown as CapturedRequest;
      const url = captured.url ?? '';
      const method = captured.method ?? 'GET';
      if (url === '/admin/banks') {
        return pageOf([bankRow({ id: '2', name: '商务库' }), bankRow({ id: '3', name: '日常库' })], {
          size: 100
        });
      }
      if (url === '/admin/sentences' && method === 'GET') {
        return pageOf(currentRows);
      }
      if (url === '/admin/sentences/s1' && method === 'PATCH') {
        const body = captured.data as {
          bankId: string;
          level: string;
          note: string;
          reason: string;
          status: string;
          tags: string[];
          zh: string;
        };
        patchBodies.push(body);
        currentRows = [
          sentenceRow({
            bankId: body.bankId,
            level: body.level,
            note: body.note,
            status: 'DISABLED',
            tags: body.tags,
            zh: body.zh
          })
        ];
        return currentRows[0] as AdminSentence;
      }
      throw new Error(`unexpected request: ${method} ${url}`);
    });
    renderPage();

    expect(await screen.findByText('他工作很努力。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^编\s*辑$/u }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('编辑题目 · s1')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('中文原句')).toHaveValue('他工作很努力。');
    expect(within(dialog).getByLabelText('标签')).toHaveValue('时态');
    expect(within(dialog).getByText(/参考译文与语块只读/u)).toBeInTheDocument();
    expect(within(dialog).getByText('He works hard.')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('中文原句'), {
      target: { value: '他每天都坚持练习英语。' }
    });
    await chooseOption(within(dialog).getByRole('combobox', { name: '难度' }), '六级');
    fireEvent.change(within(dialog).getByLabelText('标签'), {
      target: { value: '时态，搭配、写作, 高频' }
    });
    await chooseOption(within(dialog).getByRole('combobox', { name: '所属题库' }), '日常库');
    await chooseOption(within(dialog).getByRole('combobox', { name: '状态' }), '已停用');
    fireEvent.change(within(dialog).getByLabelText('解析'), { target: { value: '  新解析  ' } });

    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() => {
      expect(patchBodies[0]).toEqual({
        bankId: '3',
        level: 'CET6',
        note: '新解析',
        reason: '编辑题目',
        status: 'DISABLED',
        tags: ['时态', '搭配', '写作', '高频'],
        zh: '他每天都坚持练习英语。'
      });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已保存');
    await waitFor(() => {
      expect(screen.queryByLabelText('中文原句')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('他每天都坚持练习英语。')).toBeInTheDocument();
    expect(callsTo('/admin/sentences', 'GET').length).toBeGreaterThanOrEqual(2);
  });

  it('[AC-5] 编辑弹窗校验中文长度与解析上限，失败不发请求并保留输入', async () => {
    mockReadHandlers([bankRow()], [sentenceRow()]);
    renderPage();

    expect(await screen.findByText('他工作很努力。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^编\s*辑$/u }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText('中文原句'), { target: { value: '短句' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));
    expect(await within(dialog).findByText('中文需 4–255 个字符')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('中文原句')).toHaveValue('短句');
    expect(callsTo('/admin/sentences/s1', 'PATCH')).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('中文原句'), {
      target: { value: '长'.repeat(256) }
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));
    await waitFor(() => {
      expect(within(dialog).getByText('中文需 4–255 个字符')).toBeInTheDocument();
    });
    expect(callsTo('/admin/sentences/s1', 'PATCH')).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('中文原句'), {
      target: { value: '他每天都坚持练习英语。' }
    });
    fireEvent.change(within(dialog).getByLabelText('解析'), {
      target: { value: '解'.repeat(1001) }
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));
    expect(await within(dialog).findByText('解析最多 1000 个字符')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('解析')).toHaveValue('解'.repeat(1001));
    expect(callsTo('/admin/sentences/s1', 'PATCH')).toHaveLength(0);
  });

  it('[AC-5] 编辑接口失败保留弹窗与输入并提示错误', async () => {
    mockedRequest.mockImplementation(async config => {
      const captured = config as unknown as CapturedRequest;
      const url = captured.url ?? '';
      const method = captured.method ?? 'GET';
      if (url === '/admin/banks') {
        return pageOf([bankRow()], { size: 100 });
      }
      if (url === '/admin/sentences' && method === 'GET') {
        return pageOf([sentenceRow()]);
      }
      if (url === '/admin/sentences/s1' && method === 'PATCH') {
        throw Object.assign(new Error('请求失败'), {
          response: { data: { message: '后端校验失败' } }
        });
      }
      throw new Error(`unexpected request: ${method} ${url}`);
    });
    renderPage();

    expect(await screen.findByText('他工作很努力。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^编\s*辑$/u }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('中文原句'), {
      target: { value: '他每天都坚持练习英语。' }
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() => {
      expect(mockedShowError).toHaveBeenCalledWith('后端校验失败');
    });
    expect(screen.getByLabelText('中文原句')).toHaveValue('他每天都坚持练习英语。');
    expect(within(dialog).getByText('后端校验失败')).toBeInTheDocument();
  });

  it('[AC-5] 编辑弹窗删除走原因弹窗并 PATCH 状态为 RECYCLED', async () => {
    const statusBodies: unknown[] = [];
    mockedRequest.mockImplementation(async config => {
      const captured = config as unknown as CapturedRequest;
      const url = captured.url ?? '';
      const method = captured.method ?? 'GET';
      if (url === '/admin/banks') {
        return pageOf([bankRow()], { size: 100 });
      }
      if (url === '/admin/sentences' && method === 'GET') {
        return pageOf([sentenceRow()]);
      }
      if (url === '/admin/sentences/s1/status' && method === 'PATCH') {
        statusBodies.push(captured.data);
        return sentenceRow({ status: 'RECYCLED' });
      }
      throw new Error(`unexpected request: ${method} ${url}`);
    });
    renderPage();

    expect(await screen.findByText('他工作很努力。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^编\s*辑$/u }));
    const editDialog = await screen.findByRole('dialog');
    fireEvent.click(within(editDialog).getByRole('button', { name: /^删\s*除$/u }));

    const deleteDialog = await waitFor(() => findDialogWithText('删除题目'));
    fireEvent.click(within(deleteDialog).getByRole('button', { name: /^确\s*认$/u }));

    await waitFor(() => {
      expect(statusBodies[0]).toEqual({ reason: '内容有误', status: 'RECYCLED' });
    });
    expect(mockedShowSuccess).toHaveBeenCalledWith('已移入回收站');
    await waitFor(() => {
      expect(screen.queryByLabelText('中文原句')).not.toBeInTheDocument();
    });
  });

  it('[AC-5] 空结果展示空态', async () => {
    mockReadHandlers([bankRow()], []);
    renderPage();

    expect(await screen.findByText('没有匹配的题目。')).toBeInTheDocument();
    expect(screen.getByText('共 0 句 · 已选 0 句')).toBeInTheDocument();
  });

  it('[AC-5] 加载态在请求返回前显示表格 loading', async () => {
    mockedRequest.mockImplementation(config => {
      const captured = config as unknown as CapturedRequest;
      if (captured.url === '/admin/banks') {
        return Promise.resolve(pageOf([bankRow()], { size: 100 }));
      }
      return neverResolves();
    });
    renderPage();

    expect(await waitFor(() => document.querySelector('.ant-spin'))).not.toBeNull();
  });

  it('[AC-5] 题目加载失败展示错误并可重试恢复', async () => {
    let sentenceCalls = 0;
    mockedRequest.mockImplementation(async config => {
      const captured = config as unknown as CapturedRequest;
      const url = captured.url ?? '';
      if (url === '/admin/banks') {
        return pageOf([bankRow()], { size: 100 });
      }
      if (url === '/admin/sentences') {
        sentenceCalls += 1;
        if (sentenceCalls === 1) {
          throw new Error('服务暂时不可用');
        }
        return pageOf([sentenceRow()]);
      }
      throw new Error(`unexpected request: ${url}`);
    });
    renderPage();

    expect(await screen.findByText('题目加载失败')).toBeInTheDocument();
    expect(screen.getByText('服务暂时不可用')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^重\s*试$/u }));
    expect(await screen.findByText('他工作很努力。')).toBeInTheDocument();
    expect(sentenceCalls).toBe(2);
  });
});
