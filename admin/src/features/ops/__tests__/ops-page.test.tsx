import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formatDateTime, relativeTimeLabel } from '@/features/admin-shared/format';
import OpsPage from '@/features/ops/ops-page';
import { request } from '@/service/request';

const { showInfoMessageMock, showSuccessMessageMock } = vi.hoisted(() => ({
  showInfoMessageMock: vi.fn(),
  showSuccessMessageMock: vi.fn()
}));

vi.mock('@/config', () => ({
  showInfoMessage: showInfoMessageMock,
  showSuccessMessage: showSuccessMessageMock
}));
vi.mock('@/service/request', () => ({ request: vi.fn() }));

const mockedRequest = vi.mocked(request);

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    createdAt: '2026-11-21T02:00:00Z',
    ip: null,
    lastAccessedAt: '2026-11-21T08:30:00Z',
    sessionDigest: '7c1d2e3f…',
    sessionId: '3f9d6a1e-8b2c-4d5e-9f01-a2b3c4d5e6f7',
    username: 'learner',
    ...overrides
  };
}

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
      <OpsPage />
    </QueryClientProvider>
  );
  return client;
}

interface SessionPageResult {
  items: unknown[];
  overrides?: Partial<{
    hasNext: boolean;
    page: number;
    size: number;
    total: number;
    totalPages: number;
  }>;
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
 * 构造会话分页响应。
 * @param params 请求分页参数
 * @param result 测试夹具与可选覆盖
 * @returns 分页响应体
 */
function buildSessionsResponse(params: Record<string, unknown>, result: SessionPageResult) {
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

interface MockHandles {
  requests: RequestConfig[];
  revokes: Array<{ data: Record<string, unknown>; sessionId: string }>;
}

interface MockOptions {
  rateLimits?: unknown | (() => unknown | Promise<unknown>);
  revoke?: (input: { data: Record<string, unknown>; sessionId: string }) => unknown | Promise<unknown>;
  sessions?: (params: Record<string, unknown>) => SessionPageResult;
}

/**
 * 处理会话列表 GET 请求。
 * @param options 测试桩配置
 * @param cfg 请求配置
 * @returns 响应或 null（不是列表请求）
 */
function handleSessionsGet(options: MockOptions, cfg: RequestConfig) {
  if (cfg.url !== '/admin/ops/sessions' || (cfg.method ?? 'GET') !== 'GET') {
    return null;
  }
  const params = paramsOf(cfg);
  const result = options.sessions ? options.sessions(params) : { items: [] };
  return buildSessionsResponse(params, result);
}

/**
 * 处理限流投影 GET 请求。
 * @param options 测试桩配置
 * @param cfg 请求配置
 * @returns Promise 是否命中与响应
 */
async function handleRateLimitsGet(options: MockOptions, cfg: RequestConfig) {
  if (cfg.url !== '/admin/ops/rate-limits' || (cfg.method ?? 'GET') !== 'GET') {
    return { hit: false as const };
  }
  const value =
    typeof options.rateLimits === 'function'
      ? await options.rateLimits()
      : (options.rateLimits ?? { degraded: false, hint: null, items: [] });
  return { hit: true as const, value };
}

/**
 * 处理吊销会话 DELETE 请求。
 * @param options 测试桩配置
 * @param handles 请求观测句柄
 * @param cfg 请求配置
 * @returns Promise 是否命中与响应
 */
async function handleRevokeDelete(
  options: MockOptions,
  handles: MockHandles,
  cfg: RequestConfig
) {
  const match = cfg.url.match(/^\/admin\/ops\/sessions\/([^/]+)$/);
  if (!match || (cfg.method ?? 'GET') !== 'DELETE') {
    return { hit: false as const };
  }
  const sessionId = match[1] ?? '';
  const data = (cfg.data ?? {}) as Record<string, unknown>;
  handles.revokes.push({ data, sessionId });
  if (!options.revoke) {
    return { hit: true as const, value: undefined };
  }
  return { hit: true as const, value: await options.revoke({ data, sessionId }) };
}

function installMock(options: MockOptions) {
  const handles: MockHandles = { requests: [], revokes: [] };

  mockedRequest.mockImplementation(async config => {
    const cfg = config as unknown as RequestConfig;
    handles.requests.push(cfg);

    const sessions = handleSessionsGet(options, cfg);
    if (sessions) {
      return sessions as never;
    }

    const rateLimits = await handleRateLimitsGet(options, cfg);
    if (rateLimits.hit) {
      return rateLimits.value as never;
    }

    const revoke = await handleRevokeDelete(options, handles, cfg);
    if (revoke.hit) {
      return revoke.value as never;
    }

    throw new Error(`unexpected request: ${cfg.method ?? 'GET'} ${cfg.url}`);
  });

  return { requests: handles.requests, revokes: handles.revokes };
}

function sessionListRequests(requests: RequestConfig[]) {
  return requests.filter(
    config => config.url === '/admin/ops/sessions' && (config.method ?? 'GET') === 'GET'
  );
}

function lastSessionParams(requests: RequestConfig[]) {
  const list = sessionListRequests(requests);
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

describe('运维页', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    showInfoMessageMock.mockReset();
    showSuccessMessageMock.mockReset();
  });

  it('[AC-10] 会话列表默认分页并展示用户/摘要/IP 占位/活跃状态/时间', async () => {
    const session = sessionRow();
    const other = sessionRow({
      ip: '203.0.113.7',
      sessionDigest: 'abcd1234…',
      sessionId: 'other-session-id',
      username: 'other'
    });
    const { requests } = installMock({
      sessions: () => ({ items: [session, other] })
    });
    renderPage();

    expect(await screen.findByText('learner')).toBeInTheDocument();
    const firstRow = screen.getByText('learner').closest('tr');
    expect(firstRow).not.toBeNull();
    expect(within(firstRow as HTMLElement).getByText('7c1d2e3f…')).toBeInTheDocument();
    expect(within(firstRow as HTMLElement).getByText('—')).toBeInTheDocument();
    expect(within(firstRow as HTMLElement).getByText('活跃')).toBeInTheDocument();
    expect(
      within(firstRow as HTMLElement).getByText(
        `最近访问 ${relativeTimeLabel(session.lastAccessedAt)}`
      )
    ).toBeInTheDocument();
    expect(
      within(firstRow as HTMLElement).getByText(`创建 ${formatDateTime(session.createdAt)}`)
    ).toBeInTheDocument();
    expect(
      within(firstRow as HTMLElement).getByText(`最近 ${formatDateTime(session.lastAccessedAt)}`)
    ).toBeInTheDocument();

    expect(screen.getByText('other')).toBeInTheDocument();
    expect(screen.getByText('203.0.113.7')).toBeInTheDocument();
    expect(screen.getByText('abcd1234…')).toBeInTheDocument();
    expect(
      screen.getByText(
        'refresh 会话列表；sessionId 为会话行主键，凭据只出摘要。改密或停用会吊销该用户全部会话。'
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Redis 滑动窗口计数投影（计数/窗口为 TTL 近似）；阈值由服务端限流配置决定，不随计数展示。'
      )
    ).toBeInTheDocument();

    expect(sessionListRequests(requests)).toHaveLength(1);
    expect(lastSessionParams(requests)).toEqual({ page: 1, size: 10 });
    expect(requests.some(config => config.url === '/admin/ops/rate-limits')).toBe(true);
  });

  it('[AC-10] 会话翻页请求对应页码', async () => {
    const { requests } = installMock({
      sessions: params => {
        const page = Number(params.page ?? 1);
        const size = Number(params.size ?? 10);
        return {
          items: [sessionRow()],
          overrides: { hasNext: page < 3, page, size, total: 25, totalPages: 3 }
        };
      }
    });
    renderPage();

    await screen.findByText('learner');
    expect(lastSessionParams(requests)).toEqual({ page: 1, size: 10 });

    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(lastSessionParams(requests)).toEqual({ page: 2, size: 10 });
    });
  });

  it('[AC-10] 吊销会话：预设原因必填、取消不发请求、确认 DELETE body {reason} 并失效刷新与提示', async () => {
    const session = sessionRow();
    const { requests, revokes } = installMock({
      sessions: () => ({ items: [session] })
    });
    renderPage();

    await screen.findByText('learner');
    fireEvent.click(screen.getByRole('button', { name: /吊\s*销/u }));
    let dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText('吊销会话')).toBeInTheDocument();
    expect(within(dialog).getByText(/旧 Cookie 立即 401/)).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: '设备丢失' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: '异常登录' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: '其他' })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /取\s*消/u }));
    await settleClosedDialog();
    expect(revokes).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /吊\s*销/u }));
    dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: /确\s*认/u });
    expect(confirm).toBeEnabled();

    fireEvent.click(within(dialog).getByRole('radio', { name: '其他' }));
    expect(confirm).toBeDisabled();
    const custom = within(dialog).getByLabelText('自定义原因');
    fireEvent.change(custom, { target: { value: '   ' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(custom, { target: { value: '账号疑似泄露' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() => {
      expect(revokes).toHaveLength(1);
    });
    expect(revokes[0]).toEqual({
      data: { reason: '账号疑似泄露' },
      sessionId: session.sessionId
    });
    expect(showSuccessMessageMock).toHaveBeenCalledWith('已吊销会话 3f9d6a1e');
    await waitFor(() => {
      expect(sessionListRequests(requests).length).toBeGreaterThanOrEqual(2);
    });
    await settleClosedDialog();
  });

  it('[AC-10] 吊销失败展示后端消息并保留弹窗，可重试成功', async () => {
    let failedOnce = false;
    const { revokes } = installMock({
      sessions: () => ({ items: [sessionRow()] }),
      revoke: () => {
        if (!failedOnce) {
          failedOnce = true;
          throw backendError('会话不存在');
        }
        return undefined;
      }
    });
    renderPage();

    await screen.findByText('learner');
    fireEvent.click(screen.getByRole('button', { name: /吊\s*销/u }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /确\s*认/u }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('吊销失败');
    expect(alert).toHaveTextContent('会话不存在');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(revokes).toHaveLength(1);
    expect(revokes[0]?.data).toEqual({ reason: '设备丢失' });

    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /确\s*认/u })
    );
    await waitFor(() => {
      expect(revokes).toHaveLength(2);
    });
    await settleClosedDialog();
    expect(showSuccessMessageMock).toHaveBeenCalledWith('已吊销会话 3f9d6a1e');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('[AC-10] 限流投影正常展示维度/场景/对象/计数/窗口', async () => {
    installMock({
      rateLimits: {
        degraded: false,
        hint: null,
        items: [
          { count: 5, dimension: 'ip', scene: 'login', target: '203.0.113.7', windowSeconds: 59 },
          { count: 2, dimension: 'account', scene: 'appeal', target: 'learner', windowSeconds: null }
        ]
      },
      sessions: () => ({ items: [] })
    });
    renderPage();

    const ipRow = (await screen.findByText('203.0.113.7')).closest('tr');
    expect(ipRow).not.toBeNull();
    expect(within(ipRow as HTMLElement).getByText('IP')).toBeInTheDocument();
    expect(within(ipRow as HTMLElement).getByText('login')).toBeInTheDocument();
    expect(within(ipRow as HTMLElement).getByText('5')).toBeInTheDocument();
    expect(within(ipRow as HTMLElement).getByText('约 59 秒')).toBeInTheDocument();

    const accountRow = screen.getByText('appeal').closest('tr');
    expect(accountRow).not.toBeNull();
    expect(within(accountRow as HTMLElement).getByText('账号')).toBeInTheDocument();
    expect(within(accountRow as HTMLElement).getByText('learner')).toBeInTheDocument();
    expect(within(accountRow as HTMLElement).getByText('2')).toBeInTheDocument();
    expect(within(accountRow as HTMLElement).getByText('—')).toBeInTheDocument();

    expect(screen.getByText('没有活跃会话。')).toBeInTheDocument();
    expect(screen.queryByText('当前窗口内没有限流计数记录。')).toBeNull();
    expect(screen.queryByText(/Redis 不可用/)).toBeNull();
  });

  it('[AC-10] 限流降级时显示 hint（role=status）且不显示空态', async () => {
    installMock({
      rateLimits: {
        degraded: true,
        hint: 'Redis 不可用，限流计数暂不可见；主链路未受影响。',
        items: []
      },
      sessions: () => ({ items: [] })
    });
    renderPage();

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Redis 不可用，限流计数暂不可见；主链路未受影响。');
    expect(await screen.findByText('没有活跃会话。')).toBeInTheDocument();
    expect(screen.queryByText('当前窗口内没有限流计数记录。')).toBeNull();
    expect(screen.queryByText('限流统计加载失败')).toBeNull();
  });

  it('[AC-10] 限流为空时显示空态', async () => {
    installMock({
      rateLimits: { degraded: false, hint: null, items: [] },
      sessions: () => ({ items: [] })
    });
    renderPage();

    expect(await screen.findByText('没有活跃会话。')).toBeInTheDocument();
    expect(await screen.findByText('当前窗口内没有限流计数记录。')).toBeInTheDocument();
  });

  it('[AC-10] 会话与限流加载失败分别显示 PageError 并可重试', async () => {
    let sessionAttempts = 0;
    let rateAttempts = 0;
    installMock({
      rateLimits: () => {
        rateAttempts += 1;
        if (rateAttempts === 1) {
          throw new Error('限流服务异常');
        }
        return { degraded: false, hint: null, items: [] };
      },
      sessions: () => {
        sessionAttempts += 1;
        if (sessionAttempts === 1) {
          throw new Error('会话服务异常');
        }
        return { items: [sessionRow()] };
      }
    });
    renderPage();

    expect(await screen.findByText('会话列表加载失败')).toBeInTheDocument();
    expect(screen.getByText('会话服务异常')).toBeInTheDocument();
    expect(screen.getByText('限流统计加载失败')).toBeInTheDocument();
    expect(screen.getByText('限流服务异常')).toBeInTheDocument();

    const retryButtons = screen.getAllByRole('button', { name: /重\s*试/u });
    expect(retryButtons).toHaveLength(2);
    fireEvent.click(retryButtons[0]!);
    expect(await screen.findByText('learner')).toBeInTheDocument();
    expect(sessionAttempts).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: /重\s*试/u }));
    expect(await screen.findByText('当前窗口内没有限流计数记录。')).toBeInTheDocument();
    expect(rateAttempts).toBe(2);
  });

  it('[AC-10] 加载中显示会话与限流 loading 文案', () => {
    mockedRequest.mockImplementation(() => new Promise(() => {}));
    renderPage();

    expect(screen.getByText('正在载入会话…')).toBeInTheDocument();
    expect(screen.getByText('正在载入限流计数…')).toBeInTheDocument();
  });

  it('[AC-10] 备份恢复与判分版本为演示区，演练仅本地提示不请求', async () => {
    const { requests } = installMock({
      rateLimits: {
        degraded: false,
        hint: null,
        items: [
          { count: 5, dimension: 'ip', scene: 'login', target: '203.0.113.7', windowSeconds: 59 }
        ]
      },
      sessions: () => ({ items: [sessionRow()] })
    });
    renderPage();

    await screen.findByText('learner');
    await screen.findByText('203.0.113.7');
    const requestCountBefore = requests.length;

    expect(screen.getByText('备份与恢复')).toBeInTheDocument();
    expect(screen.getByText('判分版本')).toBeInTheDocument();
    expect(screen.getAllByText(/演示示例/)).toHaveLength(2);
    expect(screen.getAllByText('演示')).toHaveLength(2);
    expect(screen.getByText('今天 02:00')).toBeInTheDocument();
    expect(
      screen.getByText('18.4 MB · mysqldump --single-transaction')
    ).toBeInTheDocument();
    expect(screen.getByText('normalizer v2')).toBeInTheDocument();
    expect(screen.getByText('五维 100 分')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /跑一次恢复演练/u }));
    expect(requests.length).toBe(requestCountBefore);
    expect(showInfoMessageMock).toHaveBeenCalledWith('恢复演练通过（演示）');
    expect(await screen.findByRole('status')).toHaveTextContent(
      '演练完成：隔离恢复 1h42m，核心表校验和一致，登录与判分均通过。'
    );
  });
});
