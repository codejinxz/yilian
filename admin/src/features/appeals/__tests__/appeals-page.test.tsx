import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formatDateTime } from '@/features/admin-shared/format';
import AppealsPage from '@/features/appeals/appeals-page';
import { request } from '@/service/request';

const { showSuccessMessageMock } = vi.hoisted(() => ({
  showSuccessMessageMock: vi.fn()
}));

vi.mock('@/config', () => ({ showSuccessMessage: showSuccessMessageMock }));
vi.mock('@/service/request', () => ({ request: vi.fn() }));

const mockedRequest = vi.mocked(request);

const PENDING_SUPPORT = {
  annotationKey: 'slot:1',
  attemptId: 'attempt-60',
  chunkIndex: 1,
  createdAt: '2026-11-06T01:00:00Z',
  decidedAt: '2026-11-06T02:00:00Z',
  decidedBy: 'LLM',
  decisionReason: '与规范答案语义等价，可以接受',
  decisionVerdict: 'SUPPORT',
  id: 60,
  kind: 'APPEAL',
  modelSnapshot: 'stub:stub-model',
  promptVersionId: 3,
  proposedAnswer: 'pay attention on details',
  reason: '这个搭配口语里也常见',
  sentenceId: '01JSEN00000000000000000002',
  sentenceZh: '你应该注意细节。',
  status: 'PENDING',
  username: 'it-appealer'
};

const PENDING_UNAVAILABLE = {
  ...PENDING_SUPPORT,
  decidedAt: null,
  decidedBy: null,
  decisionReason: 'AI 初裁暂不可用，等待人工终审',
  decisionVerdict: 'UNAVAILABLE',
  id: 62,
  modelSnapshot: null,
  promptVersionId: null
};

const ACCEPTED_ROW = {
  ...PENDING_SUPPORT,
  decidedAt: '2026-11-06T03:00:00Z',
  decidedBy: 'ADMIN',
  decisionReason: '写法与规范答案语义等价',
  id: 61,
  status: 'ACCEPTED'
};

const WITHDRAWN_ROW = {
  ...PENDING_SUPPORT,
  decidedAt: null,
  decidedBy: null,
  decisionReason: null,
  decisionVerdict: null,
  id: 63,
  modelSnapshot: null,
  promptVersionId: null,
  sentenceId: '01JSEN_WITHDRAWN',
  sentenceZh: null,
  status: 'WITHDRAWN',
  username: null
};

interface RequestConfig {
  data?: unknown;
  method?: string;
  params?: Record<string, unknown>;
  signal?: AbortSignal;
  url: string;
}

function paramsOf(config: RequestConfig | undefined): Record<string, unknown> {
  const { signal: _signal, ...params } = config?.params ?? {};
  return params;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AppealsPage />
    </QueryClientProvider>
  );
  return client;
}

interface PageResult {
  items: unknown[];
  overrides?: Partial<{
    hasNext: boolean;
    page: number;
    size: number;
    total: number;
    totalPages: number;
  }>;
}

interface MockHandles {
  decisions: Array<{ body: Record<string, unknown>; id: string }>;
  requests: RequestConfig[];
}

interface MockOptions {
  decision?: (input: { data: Record<string, unknown>; id: string }) => unknown | Promise<unknown>;
  page?: (params: Record<string, unknown>) => PageResult;
}

/**
 * 构造带 response.data.message 的错误对象，模拟请求层抛出的接口错误形状。
 * @param message 后端错误文案
 * @returns Error 实例
 */
function backendError(message: string): Error {
  return Object.assign(new Error(message), {
    response: { data: { message } }
  });
}

/**
 * 构造申诉分页响应。
 * @param params 请求分页参数
 * @param result 测试夹具与可选覆盖
 * @returns 分页响应体
 */
function buildPageResponse(params: Record<string, unknown>, result: PageResult) {
  const page = result.overrides?.page ?? Number(params.page ?? 1);
  const size = result.overrides?.size ?? Number(params.size ?? 10);
  const total = result.overrides?.total ?? result.items.length;
  const totalPages = result.overrides?.totalPages ?? Math.max(1, Math.ceil(total / size));
  return {
    hasNext: result.overrides?.hasNext ?? page < totalPages,
    items: result.items,
    page,
    size,
    total,
    totalPages
  };
}

/**
 * 处理申诉列表 GET 请求。
 * @param options 测试桩配置
 * @param cfg 请求配置
 * @returns 响应或 null（不是列表请求）
 */
function handlePageGet(options: MockOptions, cfg: RequestConfig) {
  if (cfg.url !== '/admin/appeals' || (cfg.method ?? 'GET') !== 'GET') {
    return null;
  }
  const params = paramsOf(cfg);
  const result = options.page ? options.page(params) : { items: [] };
  return buildPageResponse(params, result);
}

/**
 * 处理终审 POST 请求。
 * @param options 测试桩配置
 * @param handles 请求观测句柄
 * @param cfg 请求配置
 * @returns Promise 是否命中与响应
 */
async function handleDecisionPost(options: MockOptions, handles: MockHandles, cfg: RequestConfig) {
  const match = cfg.url.match(/^\/admin\/appeals\/([^/]+)\/decision$/);
  if (!match || (cfg.method ?? 'GET') !== 'POST') {
    return { hit: false as const };
  }
  const id = match[1] ?? '';
  const body = (cfg.data ?? {}) as Record<string, unknown>;
  handles.decisions.push({ body, id });
  const responder = options.decision ?? (() => ({ ...ACCEPTED_ROW }));
  return { hit: true as const, value: await responder({ data: body, id }) };
}

function installMock(options: MockOptions) {
  const handles: MockHandles = { decisions: [], requests: [] };

  mockedRequest.mockImplementation(async config => {
    const cfg = config as unknown as RequestConfig;
    handles.requests.push(cfg);

    const page = handlePageGet(options, cfg);
    if (page) {
      return page as never;
    }

    const decision = await handleDecisionPost(options, handles, cfg);
    if (decision.hit) {
      return decision.value as never;
    }

    throw new Error(`unexpected request: ${cfg.method ?? 'GET'} ${cfg.url}`);
  });

  return { decisions: handles.decisions, requests: handles.requests };
}

function listRequests(requests: RequestConfig[]) {
  return requests.filter(config => config.url === '/admin/appeals');
}

function lastListParams(requests: RequestConfig[]) {
  const list = listRequests(requests);
  return paramsOf(list[list.length - 1]);
}

/**
 * 结束 Ant Design Modal 离场动画：jsdom 不触发 animationend，主动补发让离场流程收敛。
 */
async function settleClosedDialog() {
  await waitFor(() => {
    const modal = document.querySelector('.ant-modal');
    expect(modal).not.toBeNull();
    expect(modal).toHaveClass('ant-zoom-leave-active');
  });
  const modal = document.querySelector('.ant-modal');
  if (modal) {
    for (const eventName of [
      'animationend',
      'webkitAnimationEnd',
      'mozAnimationEnd',
      'MSAnimationEnd',
      'oAnimationEnd',
      'transitionend',
      'webkitTransitionEnd',
      'mozTransitionEnd',
      'MSTransitionEnd',
      'oTransitionEnd'
    ]) {
      fireEvent(modal, new Event(eventName));
    }
  }
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
}

async function chooseSelectOption(ariaLabel: string, optionText: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: ariaLabel }));
  const matches = await screen.findAllByText(optionText, {
    selector: '.ant-select-item-option-content'
  });
  const option =
    matches.find(node => !node.closest('.ant-select-dropdown-hidden')) ?? matches[matches.length - 1];
  if (!option) {
    throw new Error(`未找到选项：${optionText}`);
  }
  fireEvent.click(option);
}

describe('申诉页', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    showSuccessMessageMock.mockReset();
  });

  it('[AC-8] 首屏默认分页并渲染行字段与 AI 初裁有效意见', async () => {
    const { requests } = installMock({ page: () => ({ items: [PENDING_SUPPORT] }) });
    renderPage();

    expect(await screen.findByText('你应该注意细节。')).toBeInTheDocument();
    expect(screen.getByText('it-appealer')).toBeInTheDocument();
    expect(screen.getAllByText('申诉').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/槽位 1/)).toBeInTheDocument();
    expect(screen.getByText(/提议：pay attention on details/)).toBeInTheDocument();
    expect(screen.getByText(/理由：这个搭配口语里也常见/)).toBeInTheDocument();
    expect(
      screen.getByText(/AI 意见：支持 · 与规范答案语义等价，可以接受 · 等待人工终审/)
    ).toBeInTheDocument();
    expect(screen.getByText(/初裁模型：stub:stub-model/)).toBeInTheDocument();
    expect(screen.getByTitle(/与规范答案语义等价，可以接受 · 初裁模型：stub:stub-model/)).toBeInTheDocument();
    expect(screen.getByText('待终审')).toBeInTheDocument();
    expect(screen.getByText(formatDateTime(PENDING_SUPPORT.createdAt))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /通\s*过/u })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /驳\s*回/u })).toBeInTheDocument();
    expect(lastListParams(requests)).toEqual({ page: 1, size: 10 });
  });

  it('[AC-8] 初裁不可用行显示暂不可用占位而非 AI 结论', async () => {
    installMock({ page: () => ({ items: [PENDING_UNAVAILABLE] }) });
    renderPage();

    expect(
      await screen.findByText(/AI 初裁暂不可用 · 等待人工终审/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/AI 意见：支持/)).toBeNull();
    expect(screen.getByText('你应该注意细节。')).toBeInTheDocument();
  });

  it('[AC-8] 已终审与已撤回行只读：显示已终审、终审理由、已撤回标签与题目回退', async () => {
    installMock({ page: () => ({ items: [ACCEPTED_ROW, WITHDRAWN_ROW] }) });
    renderPage();

    expect(await screen.findByText('已通过')).toBeInTheDocument();
    expect(screen.getAllByText('已终审')).toHaveLength(2);
    expect(screen.getByText('终审理由：写法与规范答案语义等价')).toBeInTheDocument();
    expect(screen.getByText('已撤回')).toBeInTheDocument();
    expect(screen.getByText('01JSEN_WITHDRAWN')).toBeInTheDocument();
    expect(screen.getByText('未知用户')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /通\s*过/u })).toBeNull();
    expect(screen.queryByRole('button', { name: /驳\s*回/u })).toBeNull();
  });

  it('[AC-8] 状态/类型筛选与翻页发出对应参数，改筛选回到第 1 页', async () => {
    const { requests } = installMock({
      page: params => {
        const page = Number(params.page ?? 1);
        const size = Number(params.size ?? 10);
        return {
          items: [PENDING_SUPPORT],
          overrides: { hasNext: page < 3, page, size, total: 25, totalPages: 3 }
        };
      }
    });
    renderPage();

    await screen.findByText('你应该注意细节。');
    expect(lastListParams(requests)).toEqual({ page: 1, size: 10 });

    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(lastListParams(requests)).toEqual({ page: 2, size: 10 });
    });

    await chooseSelectOption('状态筛选', '待终审');
    await waitFor(() => {
      expect(lastListParams(requests)).toEqual({ page: 1, size: 10, status: 'PENDING' });
    });

    await chooseSelectOption('类型筛选', '不认同（排除）');
    await waitFor(() => {
      expect(lastListParams(requests)).toEqual({
        kind: 'DISPUTE',
        page: 1,
        size: 10,
        status: 'PENDING'
      });
    });

    await chooseSelectOption('状态筛选', '全部状态');
    await waitFor(() => {
      expect(lastListParams(requests)).toEqual({ kind: 'DISPUTE', page: 1, size: 10 });
    });
  });

  it('[AC-8] 通过申诉：ReasonDialog 必填校验、POST decision、失效相关查询并提示成功', async () => {
    const { decisions, requests } = installMock({
      page: () => ({ items: [PENDING_SUPPORT] }),
      decision: ({ data }) => ({
        ...PENDING_SUPPORT,
        decidedBy: 'ADMIN',
        decisionReason: String(data.reason),
        status: 'ACCEPTED'
      })
    });
    const client = renderPage();
    client.setQueryData(['admin', 'overview'], {});
    client.setQueryData(['overview'], {});
    client.setQueryData(['audit-logs', { page: 1, size: 20 }], { items: [] });
    client.setQueryData(['admin', 'audit-logs', { page: 1, size: 20 }], { items: [] });

    await screen.findByText('你应该注意细节。');
    fireEvent.click(screen.getByRole('button', { name: /通\s*过/u }));
    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText('通过申诉')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('radio', { name: '写法与规范答案语义等价' })
    ).toBeInTheDocument();
    const confirm = within(dialog).getByRole('button', { name: /确\s*认/u });
    expect(confirm).toBeEnabled();

    fireEvent.click(within(dialog).getByRole('radio', { name: '其他' }));
    expect(confirm).toBeDisabled();
    const custom = within(dialog).getByLabelText('自定义原因');
    expect(custom).toHaveAttribute('maxlength', '500');

    fireEvent.change(custom, { target: { value: '   ' } });
    expect(confirm).toBeDisabled();

    fireEvent.change(custom, { target: { value: '写法与规范答案语义等价' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() => {
      expect(decisions).toHaveLength(1);
    });
    expect(decisions[0]).toEqual({
      body: { reason: '写法与规范答案语义等价', status: 'ACCEPTED' },
      id: '60'
    });
    expect(showSuccessMessageMock).toHaveBeenCalledWith('申诉已通过：该写法加入可接受答案');
    await waitFor(() => {
      expect(client.getQueryState(['admin', 'overview'])?.isInvalidated).toBe(true);
      expect(client.getQueryState(['overview'])?.isInvalidated).toBe(true);
      expect(client.getQueryState(['audit-logs', { page: 1, size: 20 }])?.isInvalidated).toBe(
        true
      );
      expect(
        client.getQueryState(['admin', 'audit-logs', { page: 1, size: 20 }])?.isInvalidated
      ).toBe(true);
    });
    await settleClosedDialog();
    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThanOrEqual(2);
    });
  });

  it('[AC-8] 取消终审弹窗不发请求', async () => {
    const { decisions } = installMock({ page: () => ({ items: [PENDING_SUPPORT] }) });
    renderPage();

    await screen.findByText('你应该注意细节。');
    fireEvent.click(screen.getByRole('button', { name: /通\s*过/u }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /取\s*消/u }));

    await settleClosedDialog();
    expect(decisions).toHaveLength(0);
  });

  it('[AC-8] 驳回申诉：预设原因按结论区分并提交 REJECTED 与驳回文案', async () => {
    const { decisions } = installMock({
      page: () => ({ items: [PENDING_SUPPORT] }),
      decision: ({ data }) => ({
        ...PENDING_SUPPORT,
        decidedBy: 'ADMIN',
        decisionReason: String(data.reason),
        status: 'REJECTED'
      })
    });
    renderPage();

    await screen.findByText('你应该注意细节。');
    fireEvent.click(screen.getByRole('button', { name: /驳\s*回/u }));
    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText('驳回申诉')).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: '与参考语义不符' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: '引入新的语言错误' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: '其他' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio', { name: '写法与规范答案语义等价' })).toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: /确\s*认/u }));
    await waitFor(() => {
      expect(decisions).toHaveLength(1);
    });
    expect(decisions[0]).toEqual({
      body: { reason: '与参考语义不符', status: 'REJECTED' },
      id: '60'
    });
    expect(showSuccessMessageMock).toHaveBeenCalledWith('申诉已驳回：题目与判分不变');
  });

  it('[AC-8] 终审失败保留弹窗并展示后端消息，可重试成功', async () => {
    let failedOnce = false;
    const { decisions } = installMock({
      page: () => ({ items: [PENDING_SUPPORT] }),
      decision: ({ data }) => {
        if (!failedOnce) {
          failedOnce = true;
          throw backendError('该申诉已被终审');
        }
        return {
          ...PENDING_SUPPORT,
          decidedBy: 'ADMIN',
          decisionReason: String(data.reason),
          status: 'ACCEPTED'
        };
      }
    });
    renderPage();

    await screen.findByText('你应该注意细节。');
    fireEvent.click(screen.getByRole('button', { name: /通\s*过/u }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /确\s*认/u }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('终审失败');
    expect(alert).toHaveTextContent('该申诉已被终审');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(decisions).toHaveLength(1);

    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /确\s*认/u })
    );
    await waitFor(() => {
      expect(decisions).toHaveLength(2);
    });
    await settleClosedDialog();
    expect(showSuccessMessageMock).toHaveBeenCalledWith('申诉已通过：该写法加入可接受答案');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('[AC-8] 列表加载失败显示 PageError 并可重试', async () => {
    let attempts = 0;
    installMock({
      page: () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('服务暂时不可用');
        }
        return { items: [PENDING_SUPPORT] };
      }
    });
    renderPage();

    expect(await screen.findByText('申诉列表加载失败')).toBeInTheDocument();
    expect(screen.getByText('服务暂时不可用')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /重\s*试/u }));
    expect(await screen.findByText('你应该注意细节。')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it('[AC-8] 空列表显示空态', async () => {
    installMock({ page: () => ({ items: [] }) });
    renderPage();

    expect(await screen.findByText('没有待处理的申诉。')).toBeInTheDocument();
  });

  it('[AC-8] 加载中显示表格 loading', () => {
    mockedRequest.mockImplementation(() => new Promise(() => {}));
    renderPage();

    expect(screen.getByText('申诉')).toBeInTheDocument();
    expect(document.querySelector('.ant-spin')).not.toBeNull();
  });
});
