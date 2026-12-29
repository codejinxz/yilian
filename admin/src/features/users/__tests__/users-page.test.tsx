import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { showErrorMessage, showInfoMessage, showSuccessMessage } from '@/config';
import UsersPage from '@/features/users/users-page';
import { AUTH_QUERY_KEYS } from '@/service/api/auth/keys';
import type { AuditLog } from '@/service/api/audit-logs';
import type { PageResponse } from '@/service/api/common';
import type {
  AdminUser,
  CreatedInvite,
  InviteSummary,
  RawAttempt,
  UserAttemptSummary
} from '@/service/api/users';
import { request } from '@/service/request';
import { resetAuthState } from '@/test/auth-reset';
import { envelopeResponse, installFetchMock } from '@/test/http-mock';

// 只替换网络边界与全局提示：参数拼装、schema 校验、查询缓存、页面状态机都走真实实现
vi.mock('@/service/request', () => ({ request: vi.fn() }));
vi.mock('@/config', () => ({
  showErrorMessage: vi.fn(),
  showInfoMessage: vi.fn(),
  showSuccessMessage: vi.fn(),
  showWarningMessage: vi.fn()
}));

const mockedRequest = vi.mocked(request);
const showErrorMessageMock = vi.mocked(showErrorMessage);
const showInfoMessageMock = vi.mocked(showInfoMessage);
const showSuccessMessageMock = vi.mocked(showSuccessMessage);

interface RequestConfig {
  data?: unknown;
  method?: string;
  params?: Record<string, unknown>;
  signal?: AbortSignal;
  url: string;
}

type RequestHandler = (config: RequestConfig) => unknown | Promise<unknown>;

function setRequestHandler(handler: RequestHandler) {
  mockedRequest.mockImplementation(async config => handler(config as unknown as RequestConfig));
}

function requestCalls(): RequestConfig[] {
  return mockedRequest.mock.calls.map(call => call[0] as unknown as RequestConfig);
}

function callsFor(method: string, url: string): RequestConfig[] {
  return requestCalls().filter(
    call => (call.method ?? 'GET').toUpperCase() === method && call.url === url
  );
}

function lastCallFor(method: string, url: string): RequestConfig | undefined {
  const calls = callsFor(method, url);
  return calls[calls.length - 1];
}

function isActiveAdminCountCall(config: RequestConfig): boolean {
  return (
    config.url === '/admin/users' &&
    (config.method ?? 'GET').toUpperCase() === 'GET' &&
    config.params?.role === 'ADMIN' &&
    config.params?.status === 'active' &&
    config.params?.page === 1 &&
    config.params?.size === 1
  );
}

function listCalls(): RequestConfig[] {
  return requestCalls().filter(
    call => (call.method ?? 'GET').toUpperCase() === 'GET' && call.url === '/admin/users' && !isActiveAdminCountCall(call)
  );
}

function adminUser(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    attemptsCount: 5,
    createdAt: '2026-01-15T08:00:00Z',
    deleted: false,
    disabledReason: null,
    email: 'learner@example.com',
    enabled: true,
    id: '3',
    lastLoginAt: '2026-11-10T12:30:00Z',
    role: 'USER',
    totpEnabled: false,
    username: 'learner',
    ...overrides
  };
}

function pageOf<T>(items: T[], overrides: Partial<PageResponse<T>> = {}): PageResponse<T> {
  return {
    hasNext: false,
    items,
    page: 1,
    size: 10,
    total: items.length,
    totalPages: items.length > 0 ? 1 : 0,
    ...overrides
  };
}

function invite(overrides: Partial<InviteSummary> = {}): InviteSummary {
  return {
    codePrefix: 'YL-OLD',
    createdAt: new Date().toISOString(),
    used: true,
    usedBy: 'learner',
    ...overrides
  };
}

function attemptItem(
  overrides: Partial<UserAttemptSummary['items'][number]> = {}
): UserAttemptSummary['items'][number] {
  return {
    attemptId: '501',
    createdAt: '2026-11-20T02:00:00Z',
    kind: 'FIRST',
    mode: 'CLOZE',
    ref: 'Despite the rain, he arrived on time.',
    score: 80,
    sentenceId: '101',
    zh: '尽管下雨，他还是准时到了。',
    ...overrides
  };
}

function attemptsSummary(
  items: UserAttemptSummary['items'] = [],
  metrics: Partial<UserAttemptSummary['metrics']> = {}
): UserAttemptSummary {
  return {
    heat: Array.from({ length: 30 }, (_, index) => (index === 29 ? 2 : 0)),
    items,
    metrics: {
      activeDays30: 2,
      avgScore: 80,
      streakDays: 1,
      totalAttempts: 5,
      ...metrics
    }
  };
}

function auditLog(overrides: Partial<AuditLog> = {}): AuditLog {
  return {
    action: 'USER_DISABLE',
    actorId: '1',
    actorName: 'admin',
    actorRole: 'ADMIN',
    clientIp: '127.0.0.1',
    createdAt: new Date().toISOString(),
    durationMs: 12,
    id: '100',
    module: 'admin',
    outcome: 'SUCCESS',
    reason: '违规',
    targetId: '3',
    targetType: 'USER',
    ...overrides
  };
}

function rawAttempt(overrides: Partial<RawAttempt> = {}): RawAttempt {
  return {
    answer: { text: 'Although it was raining, he arrived on time.' },
    attemptId: '501',
    auditId: '77',
    grading: { id: '9001', result: {}, score: 80 },
    sentenceId: '101',
    userId: '3',
    ...overrides
  };
}

function exportPayload(): Record<string, unknown> {
  return {
    account: {
      createdAtUtc: '2026-01-15T08:00:00Z',
      email: 'learner@example.com',
      id: '3',
      settings: {
        dailyGoal: 3,
        desiredRetention: 0.9,
        notificationsEnabled: false,
        ratingStandard: 'TEM8',
        theme: 'paper',
        timezone: 'Asia/Shanghai'
      },
      username: 'learner'
    },
    appeals: [],
    attemptGradings: [],
    attempts: [{ id: 'a-1' }],
    exportedAtUtc: '2026-11-21T00:00:00Z',
    reviewCards: [],
    schemaVersion: 1
  };
}

interface InstallApiOptions {
  activeAdminTotal?: number;
  attempts?: UserAttemptSummary;
  auditLogs?: AuditLog[];
  invites?: InviteSummary[];
  overrides?: Record<string, RequestHandler>;
  raw?: RawAttempt;
  totalUsers?: number;
  users?: AdminUser[];
}

interface ApiState {
  activeAdminTotal: number;
  attempts: UserAttemptSummary;
  auditLogs: AuditLog[];
  invites: InviteSummary[];
  raw: RawAttempt;
  totalUsers: number;
  users: AdminUser[];
}

type StateHandler = (config: RequestConfig, state: ApiState) => unknown | Promise<unknown>;
type DynamicHandler = (
  config: RequestConfig,
  state: ApiState,
  match: RegExpMatchArray
) => unknown;

function findUser(state: ApiState, id: string): AdminUser {
  return state.users.find(user => user.id === id) ?? adminUser({ id });
}

function replaceUser(state: ApiState, updated: AdminUser): void {
  state.users = state.users.map(user => (user.id === updated.id ? updated : user));
}

function handleListUsers(config: RequestConfig, state: ApiState): unknown {
  const params = config.params ?? {};
  if (params.role === 'ADMIN' && params.status === 'active' && params.page === 1 && params.size === 1) {
    return pageOf([], {
      hasNext: false,
      page: 1,
      size: 1,
      total: state.activeAdminTotal,
      totalPages: state.activeAdminTotal > 0 ? 1 : 0
    });
  }
  const page = typeof params.page === 'number' ? params.page : 1;
  const size = typeof params.size === 'number' ? params.size : 10;
  return pageOf(state.users, {
    hasNext: page * size < state.totalUsers,
    page,
    size,
    total: state.totalUsers,
    totalPages: Math.max(1, Math.ceil(state.totalUsers / size))
  });
}

function handleAuditLogs(config: RequestConfig, state: ApiState): unknown {
  const params = config.params ?? {};
  const size = typeof params.size === 'number' ? params.size : 20;
  return pageOf(state.auditLogs, {
    hasNext: false,
    page: 1,
    size,
    total: state.auditLogs.length,
    totalPages: state.auditLogs.length > 0 ? 1 : 0
  });
}

const EXACT_HANDLERS: Record<string, StateHandler> = {
  'GET /admin/audit-logs': handleAuditLogs,
  'GET /admin/invites': (_config, state) => ({ items: state.invites }),
  'GET /admin/users': handleListUsers,
  'POST /admin/invites': () => ({
    code: 'YL-QBZN-QAZ9',
    codePrefix: 'YL-QBZN',
    createdAt: new Date().toISOString()
  })
};

function handleRolePatch(
  config: RequestConfig,
  state: ApiState,
  match: RegExpMatchArray
): AdminUser {
  const id = match[1] ?? '';
  const data = (config.data ?? {}) as { role?: AdminUser['role'] };
  const base = findUser(state, id);
  const updated: AdminUser = { ...base, role: data.role ?? base.role };
  replaceUser(state, updated);
  return updated;
}

function handleStatusPatch(
  config: RequestConfig,
  state: ApiState,
  match: RegExpMatchArray
): AdminUser {
  const id = match[1] ?? '';
  const data = (config.data ?? {}) as { enabled?: boolean };
  const base = findUser(state, id);
  const updated: AdminUser = { ...base, enabled: data.enabled ?? base.enabled };
  replaceUser(state, updated);
  return updated;
}

function handleResetPassword(match: RegExpMatchArray, state: ApiState) {
  const id = match[1] ?? '';
  const target = state.users.find(user => user.id === id);
  return { temporaryPassword: 'Tmp-Pass-123', userId: id, username: target?.username ?? 'learner' };
}

function handleDeleteUser(state: ApiState, match: RegExpMatchArray): AdminUser {
  const id = match[1] ?? '';
  const base = findUser(state, id);
  const updated: AdminUser = { ...base, deleted: true, enabled: false };
  replaceUser(state, updated);
  return updated;
}

const DYNAMIC_ROUTES: Array<{ handle: DynamicHandler; method: string; pattern: RegExp }> = [
  {
    handle: (_config, state) => state.attempts,
    method: 'GET',
    pattern: /^\/admin\/users\/([^/]+)\/attempts$/
  },
  {
    handle: (_config, state) => state.raw,
    method: 'POST',
    pattern: /^\/admin\/attempts\/([^/]+)\/raw$/
  },
  {
    handle: (config, state, match) => handleRolePatch(config, state, match),
    method: 'PATCH',
    pattern: /^\/admin\/users\/([^/]+)\/role$/
  },
  {
    handle: (config, state, match) => handleStatusPatch(config, state, match),
    method: 'PATCH',
    pattern: /^\/admin\/users\/([^/]+)\/status$/
  },
  {
    handle: (_config, state, match) => handleResetPassword(match, state),
    method: 'POST',
    pattern: /^\/admin\/users\/([^/]+)\/reset-password$/
  },
  {
    handle: () => null,
    method: 'POST',
    pattern: /^\/admin\/users\/([^/]+)\/reset-2fa$/
  },
  {
    handle: (_config, state, match) => handleDeleteUser(state, match),
    method: 'DELETE',
    pattern: /^\/admin\/users\/([^/]+)$/
  }
];

function dispatchRequest(
  config: RequestConfig,
  state: ApiState,
  overrides: Record<string, RequestHandler>
): unknown | Promise<unknown> {
  const method = (config.method ?? 'GET').toUpperCase();
  const key = `${method} ${config.url}`;
  const override = overrides[key];
  if (override) {
    return override(config);
  }
  const exactHandler = EXACT_HANDLERS[key];
  if (exactHandler) {
    return exactHandler(config, state);
  }
  for (const route of DYNAMIC_ROUTES) {
    const match = method === route.method ? config.url.match(route.pattern) : null;
    if (match) {
      return route.handle(config, state, match);
    }
  }
  throw new Error(`未预期的请求: ${key}`);
}

function installApi(options: InstallApiOptions = {}) {
  const state: ApiState = {
    activeAdminTotal: options.activeAdminTotal ?? 2,
    attempts: options.attempts ?? attemptsSummary(),
    auditLogs: options.auditLogs ?? [],
    invites: options.invites ?? [],
    raw: options.raw ?? rawAttempt(),
    totalUsers: options.totalUsers ?? (options.users ?? [adminUser()]).length,
    users: options.users ?? [adminUser()]
  };

  setRequestHandler(config => dispatchRequest(config, state, options.overrides ?? {}));
  return state;
}

function renderPage(currentUserId = '1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(AUTH_QUERY_KEYS.USER_INFO, {
    buttons: [],
    nickname: 'admin',
    roles: ['ADMIN'],
    userId: currentUserId,
    userName: 'admin'
  });
  const view = render(
    <QueryClientProvider client={client}>
      <UsersPage />
    </QueryClientProvider>
  );
  return { client, ...view };
}

function findDrawer(): HTMLElement {
  const drawer = screen.getAllByRole('dialog').find(node => within(node).queryByText('账户'));
  if (!drawer) {
    throw new Error('用户抽屉未渲染');
  }
  return drawer;
}

function findReasonDialog(description: RegExp): HTMLElement {
  const dialog = screen
    .getAllByRole('dialog')
    .find(
      node =>
        within(node).queryByText(description) && within(node).queryByRole('button', { name: /^取\s*消$/ })
    );
  if (!dialog) {
    throw new Error(`未找到原因弹窗: ${description}`);
  }
  return dialog;
}

function findDialogByText(text: string): HTMLElement {
  const dialog = screen.getAllByRole('dialog').find(node => within(node).queryByText(text));
  if (!dialog) {
    throw new Error(`未找到弹窗: ${text}`);
  }
  return dialog;
}

function confirmButton(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole('button', { name: /^确\s*认$/ });
}

function cancelButton(dialog: HTMLElement): HTMLElement {
  return within(dialog).getByRole('button', { name: /^取\s*消$/ });
}

async function openDrawerFor(username = 'learner'): Promise<HTMLElement> {
  await screen.findByText(username);
  fireEvent.click(screen.getByText(username));
  const drawer = await screen.findByRole('dialog');
  await within(drawer).findByText('账户');
  return drawer;
}

let clipboardWriteText: ReturnType<typeof vi.fn>;
let createObjectURLMock: ReturnType<typeof vi.fn>;
let revokeObjectURLMock: ReturnType<typeof vi.fn>;

describe('用户管理页', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedRequest.mockReset();
    resetAuthState();
    clipboardWriteText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: clipboardWriteText }
    });
    createObjectURLMock = vi.fn(() => 'blob:mock-url');
    revokeObjectURLMock = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURLMock,
      writable: true
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURLMock,
      writable: true
    });
  });

  it('[AC-3] 首屏请求 page=1/size=10 且空值不传参，展示用户字段与空值占位', async () => {
    installApi({
      users: [
        adminUser(),
        adminUser({
          attemptsCount: undefined,
          email: null,
          id: '4',
          lastLoginAt: null,
          role: 'ADMIN',
          totpEnabled: true,
          username: 'guard'
        })
      ]
    });
    renderPage();

    expect(await screen.findByText('learner')).toBeInTheDocument();
    expect(listCalls()).toHaveLength(1);
    expect(listCalls()[0]?.params).toEqual({ page: 1, size: 10 });

    const table = screen.getByRole('table');
    expect(within(table).getByText('learner@example.com')).toBeInTheDocument();
    expect(within(table).getByText('未绑定邮箱')).toBeInTheDocument();
    expect(within(table).getByText('管理员')).toBeInTheDocument();
    expect(within(table).getAllByText('用户').length).toBeGreaterThan(0);
    expect(within(table).getAllByText('正常').length).toBe(2);
    expect(within(table).getByText('已开启')).toBeInTheDocument();
    expect(within(table).getByText('从未登录')).toBeInTheDocument();
    expect(within(table).getAllByText(/2026-01-15/).length).toBeGreaterThanOrEqual(1);
    expect(within(table).getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('[AC-3] 筛选：关键字去空格、角色与状态精确值，查询回第 1 页', async () => {
    installApi({ totalUsers: 25, users: [adminUser()] });
    renderPage('1');
    await screen.findByText('learner');

    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(listCalls().at(-1)?.params).toEqual({ page: 2, size: 10 });
    });

    fireEvent.change(screen.getByLabelText('搜索用户名或邮箱'), {
      target: { value: '  learner  ' }
    });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '角色筛选' }));
    fireEvent.click(await screen.findByText('管理员', { selector: '.ant-select-item-option-content' }));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '状态筛选' }));
    fireEvent.click(await screen.findByText('已禁用', { selector: '.ant-select-item-option-content' }));
    fireEvent.click(screen.getByRole('button', { name: /^查\s*询$/ }));

    await waitFor(() => {
      expect(listCalls().at(-1)?.params).toEqual({
        keyword: 'learner',
        page: 1,
        role: 'ADMIN',
        size: 10,
        status: 'disabled'
      });
    });
  });

  it('[AC-3] 翻页与改页大小：携带新页码/页大小，改页大小回到第 1 页', async () => {
    installApi({ totalUsers: 60, users: [adminUser()] });
    renderPage('1');
    await screen.findByText('learner');

    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(listCalls().at(-1)?.params).toEqual({ page: 2, size: 10 });
    });

    fireEvent.mouseDown(
      await waitFor(() => {
        const combo = document.querySelector('.ant-pagination-options input[role="combobox"]');
        if (!combo) {
          throw new Error('页大小选择器尚未渲染');
        }
        return combo;
      })
    );
    fireEvent.click(
      await screen.findByText(/^20\s*(?:\/\s*page|条\/页)$/u, {
        selector: '.ant-select-item-option-content'
      })
    );

    await waitFor(() => {
      expect(listCalls().at(-1)?.params).toEqual({ page: 1, size: 20 });
    });
  });

  it('[AC-3] 列表空结果展示空态', async () => {
    installApi({ totalUsers: 0, users: [] });
    renderPage('1');

    expect(await screen.findByText('没有匹配的用户')).toBeInTheDocument();
  });

  it('[AC-3] 列表加载中：请求未返回前表格展示加载指示', async () => {
    installApi({
      overrides: {
        'GET /admin/users': () =>
          new Promise<void>(() => {
            // 保持在途状态以断言加载指示
          })
      }
    });
    const { container } = renderPage('1');

    await waitFor(() => {
      expect(container.querySelector('.ant-spin')).not.toBeNull();
    });
  });

  it('[AC-3] 列表加载失败：展示后端文案并可重试恢复', async () => {
    let fail = true;
    installApi({
      overrides: {
        'GET /admin/users': () => {
          if (fail) {
            fail = false;
            return Promise.reject(new Error('服务暂时不可用'));
          }
          return pageOf([adminUser()]);
        }
      }
    });
    renderPage('1');

    expect(await screen.findByText('用户列表加载失败')).toBeInTheDocument();
    expect(screen.getByText('服务暂时不可用')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^重\s*试$/ }));

    expect(await screen.findByText('learner')).toBeInTheDocument();
    expect(listCalls()).toHaveLength(2);
  });

  it('[AC-3] 邀请码历史仅显示前缀与状态时间，点击前缀提示而非伪造复制', async () => {
    installApi({
      invites: [invite({ codePrefix: 'YL-OLD', createdAt: new Date().toISOString(), used: true })]
    });
    renderPage('1');

    expect(await screen.findByText('YL-OLD')).toBeInTheDocument();
    expect(screen.getByText('已用')).toBeInTheDocument();
    expect(screen.getByText(/今天 \d{2}:\d{2}/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /YL-OLD/ }));

    expect(showInfoMessageMock).toHaveBeenCalledWith('完整码仅在生成时展示一次，请重新生成');
    expect(clipboardWriteText).not.toHaveBeenCalled();
  });

  it('[AC-3] 生成邀请码：POST 后显示一次性明文并复制，失效邀请码与审计缓存', async () => {
    installApi({ invites: [invite({ codePrefix: 'YL-OLD', used: true })] });
    const { client } = renderPage('1');
    await screen.findByText('YL-OLD');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');

    fireEvent.click(screen.getByRole('button', { name: /^生\s*成$/ }));

    await waitFor(() => {
      expect(callsFor('POST', '/admin/invites')).toHaveLength(1);
    });
    expect(await screen.findByText('YL-QBZN-QAZ9')).toBeInTheDocument();
    expect(screen.getByText('未用')).toBeInTheDocument();
    expect(showSuccessMessageMock).toHaveBeenCalledWith('已生成邀请码 YL-QBZN-QAZ9');
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'invites'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['audit-logs'] });

    fireEvent.click(screen.getByRole('button', { name: '复制邀请码 YL-QBZN-QAZ9' }));
    await waitFor(() => {
      expect(clipboardWriteText).toHaveBeenCalledWith('YL-QBZN-QAZ9');
      expect(showSuccessMessageMock).toHaveBeenCalledWith('已复制邀请码 YL-QBZN-QAZ9');
    });
  });

  it('[AC-3] 生成邀请码加载中禁用按钮防止重复提交', async () => {
    let resolveCreate!: (value: CreatedInvite) => void;
    installApi({
      overrides: {
        'POST /admin/invites': () =>
          new Promise<CreatedInvite>(resolve => {
            resolveCreate = resolve;
          })
      }
    });
    renderPage('1');

    const generate = await screen.findByRole('button', { name: /^生\s*成$/ });
    fireEvent.click(generate);
    await waitFor(() => {
      expect(callsFor('POST', '/admin/invites')).toHaveLength(1);
    });
    expect(generate).toBeDisabled();
    fireEvent.click(generate);
    expect(callsFor('POST', '/admin/invites')).toHaveLength(1);

    resolveCreate({
      code: 'YL-QBZN-QAZ9',
      codePrefix: 'YL-QBZN',
      createdAt: new Date().toISOString()
    });
    await waitFor(() => {
      expect(showSuccessMessageMock).toHaveBeenCalledWith('已生成邀请码 YL-QBZN-QAZ9');
    });
  });

  it('[AC-3] 生成邀请码失败透出后端文案', async () => {
    installApi({
      overrides: {
        'POST /admin/invites': () => Promise.reject(new Error('邀请码配额已用尽'))
      }
    });
    renderPage('1');

    fireEvent.click(await screen.findByRole('button', { name: /^生\s*成$/ }));

    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('邀请码配额已用尽');
    });
  });

  it('[AC-3] 邀请码复制失败提示手动抄写', async () => {
    clipboardWriteText.mockRejectedValueOnce(new Error('denied'));
    installApi({});
    renderPage('1');

    fireEvent.click(await screen.findByRole('button', { name: /^生\s*成$/ }));
    await screen.findByText('YL-QBZN-QAZ9');
    fireEvent.click(screen.getByRole('button', { name: '复制邀请码 YL-QBZN-QAZ9' }));

    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('复制失败，请手动抄写');
    });
    expect(showSuccessMessageMock).not.toHaveBeenCalledWith('已复制邀请码 YL-QBZN-QAZ9');
  });

  it('[AC-3] 打开用户抽屉：加载练习指标/30 天热力/最近练习与最近审计', async () => {
    installApi({
      auditLogs: [auditLog()],
      attempts: attemptsSummary([attemptItem()], {
        activeDays30: 4,
        avgScore: 75,
        streakDays: 3,
        totalAttempts: 8
      })
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    expect(within(drawer).getByText('learner')).toBeInTheDocument();
    expect(within(drawer).getAllByText(/learner@example.com/).length).toBeGreaterThan(0);

    expect(await within(drawer).findByText('累计答题')).toBeInTheDocument();
    expect(within(drawer).getByText('8')).toBeInTheDocument();
    expect(within(drawer).getByText('75%')).toBeInTheDocument();
    expect(within(drawer).getByText('3 天')).toBeInTheDocument();
    expect(within(drawer).getByText('4 天')).toBeInTheDocument();
    expect(within(drawer).getByText('尽管下雨，他还是准时到了。')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: '查看作答' })).toBeInTheDocument();
    expect(within(drawer).getByLabelText('近 30 天练习热力').querySelectorAll('i')).toHaveLength(30);

    expect(await within(drawer).findByText('停用账号 · 违规')).toBeInTheDocument();

    expect(callsFor('GET', '/admin/users/3/attempts')).toHaveLength(1);
    const auditCall = callsFor('GET', '/admin/audit-logs').find(
      call => call.params?.keyword === 'learner'
    );
    expect(auditCall?.params).toEqual({ keyword: 'learner', page: 1, size: 5 });
  });

  it('[AC-3] 抽屉选中用户独立保存：翻页到不含该用户的列表后仍展示原用户', async () => {
    installApi({
      attempts: attemptsSummary([attemptItem()]),
      overrides: {
        'GET /admin/users': config => {
          const params = (config.params ?? {}) as Record<string, unknown>;
          if (params.role === 'ADMIN' && params.status === 'active' && params.size === 1) {
            return pageOf([], { page: 1, size: 1, total: 2, totalPages: 1 });
          }
          const page = typeof params.page === 'number' ? params.page : 1;
          const items =
            page === 1
              ? [adminUser(), adminUser({ id: '4', username: 'other' })]
              : [adminUser({ id: '5', username: 'page2-user' })];
          return pageOf(items, { hasNext: page < 3, page, size: 10, total: 25, totalPages: 3 });
        }
      }
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');
    expect(within(drawer).getByText('learner')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(screen.getByText('page2-user')).toBeInTheDocument();
    });

    expect(within(findDrawer()).getByText('learner')).toBeInTheDocument();
    expect(within(findDrawer()).getByText('尽管下雨，他还是准时到了。')).toBeInTheDocument();
  });

  it('[AC-3] 抽屉练习与审计加载中展示占位，加载完成后渲染内容', async () => {
    let resolveAttempts!: (value: UserAttemptSummary) => void;
    let resolveAudit!: (value: PageResponse<AuditLog>) => void;
    installApi({
      overrides: {
        'GET /admin/audit-logs': () =>
          new Promise<PageResponse<AuditLog>>(resolve => {
            resolveAudit = resolve;
          }),
        'GET /admin/users/3/attempts': () =>
          new Promise<UserAttemptSummary>(resolve => {
            resolveAttempts = resolve;
          })
      }
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    expect(within(drawer).getByText('正在载入练习记录…')).toBeInTheDocument();
    expect(within(drawer).getByText('正在载入审计记录…')).toBeInTheDocument();

    resolveAttempts(attemptsSummary([attemptItem()]));
    resolveAudit(pageOf([auditLog()], { page: 1, size: 5, total: 1, totalPages: 1 }));

    expect(await within(drawer).findByText('累计答题')).toBeInTheDocument();
    expect(await within(drawer).findByText('停用账号 · 违规')).toBeInTheDocument();
  });

  it('[AC-3] 抽屉练习加载失败可重试，且不影响审计与账户操作', async () => {
    let fail = true;
    installApi({
      auditLogs: [auditLog()],
      overrides: {
        'GET /admin/users/3/attempts': () => {
          if (fail) {
            fail = false;
            return Promise.reject(new Error('练习记录不可用'));
          }
          return attemptsSummary([attemptItem()]);
        }
      }
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    expect(await within(drawer).findByText('练习记录加载失败')).toBeInTheDocument();
    expect(within(drawer).getByText('练习记录不可用')).toBeInTheDocument();
    expect(await within(drawer).findByText('停用账号 · 违规')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: '重置密码' })).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: /^重\s*试$/ }));

    expect(await within(drawer).findByText('累计答题')).toBeInTheDocument();
    expect(within(drawer).getByText('尽管下雨，他还是准时到了。')).toBeInTheDocument();
  });

  it('[AC-3] 抽屉审计加载失败可重试，且不影响练习记录', async () => {
    let fail = true;
    installApi({
      attempts: attemptsSummary([attemptItem()]),
      overrides: {
        'GET /admin/audit-logs': () => {
          if (fail) {
            fail = false;
            return Promise.reject(new Error('审计不可用'));
          }
          return pageOf([auditLog()], { page: 1, size: 5, total: 1, totalPages: 1 });
        }
      }
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    expect(await within(drawer).findByText('审计记录加载失败')).toBeInTheDocument();
    expect(within(drawer).getByText('审计不可用')).toBeInTheDocument();
    expect(await within(drawer).findByText('累计答题')).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: /^重\s*试$/ }));

    expect(await within(drawer).findByText('停用账号 · 违规')).toBeInTheDocument();
  });

  it('[AC-3] 抽屉空态：显示无练习记录提示、零热力与无审计提示', async () => {
    installApi({
      attempts: attemptsSummary([], {
        activeDays30: 0,
        avgScore: null,
        streakDays: 0,
        totalAttempts: 0
      })
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    expect(await within(drawer).findByText('这个用户还没有练习记录。')).toBeInTheDocument();
    expect(await within(drawer).findByText('暂无相关记录')).toBeInTheDocument();
    expect(within(drawer).getByLabelText('近 30 天练习热力').querySelectorAll('i')).toHaveLength(30);
    expect(within(drawer).getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });

  it('[AC-3] 变更角色：自定义空原因禁用确认，提交后 PATCH role 并失效全部相关缓存', async () => {
    installApi({
      users: [
        adminUser({ id: '3', role: 'USER', username: 'learner' }),
        adminUser({ email: 'admin@example.com', id: '1', role: 'ADMIN', username: 'admin' })
      ]
    });
    const { client } = renderPage('1');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    const drawer = await openDrawerFor('learner');

    fireEvent.mouseDown(within(drawer).getByRole('combobox', { name: '用户角色' }));
    fireEvent.click(await screen.findByText('管理员', { selector: '.ant-select-item-option-content' }));
    const dialog = await waitFor(() => findReasonDialog(/将 learner 改为管理员/));

    fireEvent.click(within(dialog).getByRole('radio', { name: '其他' }));
    expect(confirmButton(dialog)).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('自定义原因'), {
      target: { value: '团队调整' }
    });
    expect(confirmButton(dialog)).not.toBeDisabled();

    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(lastCallFor('PATCH', '/admin/users/3/role')?.data).toEqual({
        reason: '团队调整',
        role: 'ADMIN'
      });
    });
    await waitFor(() => {
      expect(showSuccessMessageMock).toHaveBeenCalledWith('已改为管理员');
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'users'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'overview'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['audit-logs'] });
    await waitFor(() => {
      expect(within(findDrawer()).getAllByText(/管理员/).length).toBeGreaterThan(0);
    });
  });

  it('[AC-3] 写操作失败：展示后端错误并保留原因弹窗与自定义输入', async () => {
    installApi({
      overrides: {
        'PATCH /admin/users/3/role': () => Promise.reject(new Error('不能修改该用户角色'))
      }
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    fireEvent.mouseDown(within(drawer).getByRole('combobox', { name: '用户角色' }));
    fireEvent.click(await screen.findByText('管理员', { selector: '.ant-select-item-option-content' }));
    const dialog = await waitFor(() => findReasonDialog(/将 learner 改为管理员/));
    fireEvent.click(within(dialog).getByRole('radio', { name: '其他' }));
    fireEvent.change(within(dialog).getByLabelText('自定义原因'), {
      target: { value: '测试原因' }
    });
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('不能修改该用户角色');
    });
    const dialogAfter = findReasonDialog(/将 learner 改为管理员/);
    expect(within(dialogAfter).getByLabelText('自定义原因')).toHaveValue('测试原因');
    expect(within(findDrawer()).getByText('learner')).toBeInTheDocument();
    expect(showSuccessMessageMock).not.toHaveBeenCalled();
  });

  it('[AC-3] 停用与恢复账号：PATCH status 携带 enabled 与原因并失效用户缓存', async () => {
    installApi({});
    const { client } = renderPage('1');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(within(drawer).getByRole('button', { name: '停用账号' }));
    const disableDialog = await waitFor(() => findReasonDialog(/停用后立即踢下线/));
    fireEvent.click(confirmButton(disableDialog));

    await waitFor(() => {
      expect(lastCallFor('PATCH', '/admin/users/3/status')?.data).toEqual({
        enabled: false,
        reason: '违规'
      });
    });
    await waitFor(() => {
      expect(showSuccessMessageMock).toHaveBeenCalledWith('已停用');
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'users'] });

    await waitFor(() => {
      expect(within(findDrawer()).getByRole('button', { name: '恢复账号' })).toBeInTheDocument();
    });
    fireEvent.click(within(findDrawer()).getByRole('button', { name: '恢复账号' }));
    const enableDialog = await waitFor(() =>
      findReasonDialog(/恢复 learner 的登录与练习权限/)
    );
    expect(within(enableDialog).getByRole('radio', { name: '用户申请恢复' })).toBeChecked();
    fireEvent.click(confirmButton(enableDialog));

    await waitFor(() => {
      expect(lastCallFor('PATCH', '/admin/users/3/status')?.data).toEqual({
        enabled: true,
        reason: '用户申请恢复'
      });
      expect(showSuccessMessageMock).toHaveBeenCalledWith('已恢复');
    });
  });

  it('[AC-3] 重置密码：POST 带原因，临时口令仅在 Modal 展示一次并可复制', async () => {
    installApi({});
    const { client } = renderPage('1');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    clipboardWriteText
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValue(undefined);
    const drawer = await openDrawerFor('learner');

    fireEvent.click(within(drawer).getByRole('button', { name: '重置密码' }));
    const dialog = await waitFor(() => findReasonDialog(/将生成一次性临时口令/));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(lastCallFor('POST', '/admin/users/3/reset-password')?.data).toEqual({
        reason: '用户忘记密码'
      });
    });
    expect(await screen.findByText('Tmp-Pass-123')).toBeInTheDocument();
    expect(screen.getAllByText(/仅显示一次/).length).toBeGreaterThan(0);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'users'] });

    const copyButton = screen.getByRole('button', { name: '复制' });
    fireEvent.click(copyButton);
    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('复制失败，请手动抄写');
    });
    fireEvent.click(copyButton);
    await waitFor(() => {
      expect(clipboardWriteText).toHaveBeenCalledWith('Tmp-Pass-123');
      expect(showSuccessMessageMock).toHaveBeenCalledWith('已复制临时口令');
    });

    const tempDialog = findDialogByText('临时口令（仅显示一次）');
    fireEvent.click(within(tempDialog).getByRole('button', { name: '关闭' }));
    await waitFor(() => {
      expect(screen.queryByText('Tmp-Pass-123')).not.toBeInTheDocument();
    });
  });

  it('[AC-3] 重置两步验证：POST reset-2fa 带原因并提示结果', async () => {
    installApi({ users: [adminUser({ totpEnabled: true })] });
    const { client } = renderPage('1');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    const drawer = await openDrawerFor('learner');
    expect(within(drawer).getByText(/已开启（登录需动态码）/)).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: '重置两步验证' }));
    const dialog = await waitFor(() => findReasonDialog(/清空该用户的 TOTP 注册/));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(lastCallFor('POST', '/admin/users/3/reset-2fa')?.data).toEqual({
        reason: '用户丢失验证器'
      });
      expect(showSuccessMessageMock).toHaveBeenCalledWith(
        '已重置两步验证：注册与恢复码已清空，该用户全部会话已吊销'
      );
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'users'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['audit-logs'] });
  });

  it('[AC-3] 删除账号：说明 30 天冷静期，DELETE 带原因并关闭抽屉', async () => {
    installApi({});
    const { client } = renderPage('1');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(within(drawer).getByRole('button', { name: '删除账号' }));
    const dialog = await waitFor(() => findReasonDialog(/软删 30 天后彻底删除/));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(lastCallFor('DELETE', '/admin/users/3')?.data).toEqual({ reason: '用户申请' });
    });
    await waitFor(() => {
      expect(showSuccessMessageMock).toHaveBeenCalledWith('已进入 30 天冷静期，期间可恢复');
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'users'] });
    await waitFor(() => {
      expect(screen.queryByText('账户')).not.toBeInTheDocument();
    });
  });

  it('[AC-3] 导出数据：原因必填 → GET export 裸 fetch，Blob 下载并提示', async () => {
    installApi({});
    const fetchMock = installFetchMock();
    fetchMock.respondWith(call => {
      if (call.url.startsWith('/api/admin/users/3/export')) {
        return new Response(JSON.stringify(exportPayload()), {
          headers: { 'Content-Type': 'application/json' },
          status: 200
        });
      }
      return envelopeResponse(404, { code: 40400, data: null, message: '未预期的请求' });
    });
    const clickedAnchors: HTMLAnchorElement[] = [];
    function recordAnchorClick(this: HTMLAnchorElement) {
      clickedAnchors.push(this);
    }
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(recordAnchorClick);
    const { client } = renderPage('1');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(within(drawer).getByRole('button', { name: '导出数据' }));
    const dialog = await waitFor(() => findReasonDialog(/导出该用户的账号与答题记录/));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(fetchMock.calls).toHaveLength(1);
    });
    const url = new URL(fetchMock.calls[0]?.url ?? '', 'http://localhost');
    expect(url.pathname).toBe('/api/admin/users/3/export');
    expect(url.searchParams.get('reason')).toBe('用户申请');
    expect(clickedAnchors).toHaveLength(1);
    expect(clickedAnchors[0]?.download).toMatch(/^yilian-export-user-3-\d{4}-\d{2}-\d{2}\.json$/);
    expect(createObjectURLMock).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:mock-url');
    expect(showSuccessMessageMock).toHaveBeenCalledWith('已下载 3 的数据导出包（1 条答题）');
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'users'] });
    clickSpy.mockRestore();
  });

  it('[AC-3] 导出失败：透出后端文案，不下载且保留原因弹窗', async () => {
    installApi({});
    const fetchMock = installFetchMock();
    fetchMock.respondWith(() =>
      envelopeResponse(404, { code: 40400, data: null, message: '用户不存在' })
    );
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(within(drawer).getByRole('button', { name: '导出数据' }));
    const dialog = await waitFor(() => findReasonDialog(/导出该用户的账号与答题记录/));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('用户不存在');
    });
    expect(createObjectURLMock).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
    expect(findReasonDialog(/导出该用户的账号与答题记录/)).toBeInTheDocument();
    expect(within(findDrawer()).getByRole('button', { name: '导出数据' })).toBeInTheDocument();
    clickSpy.mockRestore();
  });

  it('[AC-3] 查看作答原文：ReasonDialog → POST raw → Modal 展示答案/参考/判分', async () => {
    installApi({ attempts: attemptsSummary([attemptItem()]), raw: rawAttempt() });
    const { client } = renderPage('1');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(await within(drawer).findByRole('button', { name: '查看作答' }));
    const dialog = await waitFor(() => findReasonDialog(/答题原文默认不可见/));
    fireEvent.click(within(dialog).getByRole('radio', { name: '内容纠错' }));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(lastCallFor('POST', '/admin/attempts/501/raw')?.data).toEqual({
        reason: '内容纠错'
      });
    });
    const rawDialog = await waitFor(() => findDialogByText('作答原文 · 已记入审计'));
    expect(within(rawDialog).getByText('尽管下雨，他还是准时到了。')).toBeInTheDocument();
    expect(
      within(rawDialog).getByText('Although it was raining, he arrived on time.')
    ).toBeInTheDocument();
    expect(within(rawDialog).getByText('Despite the rain, he arrived on time.')).toBeInTheDocument();
    expect(within(rawDialog).getByText('判分 80 分')).toBeInTheDocument();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['audit-logs'] });
  });

  it('[AC-3] 取消查看作答原因弹窗不发送 raw 请求', async () => {
    installApi({ attempts: attemptsSummary([attemptItem()]) });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(await within(drawer).findByRole('button', { name: '查看作答' }));
    const dialog = await waitFor(() => findReasonDialog(/答题原文默认不可见/));
    fireEvent.click(cancelButton(dialog));

    expect(callsFor('POST', '/admin/attempts/501/raw')).toHaveLength(0);
    expect(within(findDrawer()).getByText('尽管下雨，他还是准时到了。')).toBeInTheDocument();
  });

  it('[AC-3] 查看作答失败保留抽屉与自定义原因输入并提示', async () => {
    installApi({
      attempts: attemptsSummary([attemptItem()]),
      overrides: {
        'POST /admin/attempts/501/raw': () => Promise.reject(new Error('原文保留期已过，无法查看'))
      }
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(await within(drawer).findByRole('button', { name: '查看作答' }));
    const dialog = await waitFor(() => findReasonDialog(/答题原文默认不可见/));
    fireEvent.click(within(dialog).getByRole('radio', { name: '其他' }));
    fireEvent.change(within(dialog).getByLabelText('自定义原因'), {
      target: { value: '排查误判' }
    });
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('原文保留期已过，无法查看');
    });
    expect(callsFor('POST', '/admin/attempts/501/raw')).toHaveLength(1);
    const dialogAfter = findReasonDialog(/答题原文默认不可见/);
    expect(within(dialogAfter).getByLabelText('自定义原因')).toHaveValue('排查误判');
    expect(within(findDrawer()).getByText('尽管下雨，他还是准时到了。')).toBeInTheDocument();
    expect(within(findDrawer()).getByRole('button', { name: '查看作答' })).toBeInTheDocument();
  });

  it('[AC-3] 停用失败：展示后端错误并保留原因弹窗与已选原因', async () => {
    installApi({
      overrides: {
        'PATCH /admin/users/3/status': () => Promise.reject(new Error('不能停用该账号'))
      }
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(within(drawer).getByRole('button', { name: '停用账号' }));
    const dialog = await waitFor(() => findReasonDialog(/停用后立即踢下线/));
    fireEvent.click(within(dialog).getByRole('radio', { name: '长期未使用' }));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('不能停用该账号');
    });
    const dialogAfter = findReasonDialog(/停用后立即踢下线/);
    expect(within(dialogAfter).getByRole('radio', { name: '长期未使用' })).toBeChecked();
    expect(within(findDrawer()).getByRole('button', { name: '停用账号' })).toBeInTheDocument();
  });

  it('[AC-3] 重置密码失败：展示后端错误并保留原因弹窗', async () => {
    installApi({
      overrides: {
        'POST /admin/users/3/reset-password': () => Promise.reject(new Error('重置过于频繁'))
      }
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(within(drawer).getByRole('button', { name: '重置密码' }));
    const dialog = await waitFor(() => findReasonDialog(/将生成一次性临时口令/));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('重置过于频繁');
    });
    expect(findReasonDialog(/将生成一次性临时口令/)).toBeInTheDocument();
    expect(screen.queryByText('临时口令（仅显示一次）')).not.toBeInTheDocument();
  });

  it('[AC-3] 重置两步验证失败：保留原因弹窗并展示后端错误', async () => {
    installApi({
      overrides: {
        'POST /admin/users/3/reset-2fa': () => Promise.reject(new Error('2FA 重置失败'))
      },
      users: [adminUser({ totpEnabled: true })]
    });
    renderPage('1');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(within(drawer).getByRole('button', { name: '重置两步验证' }));
    const dialog = await waitFor(() => findReasonDialog(/清空该用户的 TOTP 注册/));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('2FA 重置失败');
    });
    expect(findReasonDialog(/清空该用户的 TOTP 注册/)).toBeInTheDocument();
    expect(within(findDrawer()).getByText(/已开启（登录需动态码）/)).toBeInTheDocument();
  });

  it('[AC-3] 删除失败：展示后端错误并保留抽屉与原因弹窗', async () => {
    installApi({
      overrides: {
        'DELETE /admin/users/3': () => Promise.reject(new Error('不能删除该账号'))
      }
    });
    const { client } = renderPage('1');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    const drawer = await openDrawerFor('learner');

    fireEvent.click(within(drawer).getByRole('button', { name: '删除账号' }));
    const dialog = await waitFor(() => findReasonDialog(/软删 30 天后彻底删除/));
    fireEvent.click(confirmButton(dialog));

    await waitFor(() => {
      expect(showErrorMessageMock).toHaveBeenCalledWith('不能删除该账号');
    });
    expect(findReasonDialog(/软删 30 天后彻底删除/)).toBeInTheDocument();
    expect(within(findDrawer()).getByText('learner')).toBeInTheDocument();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it('[AC-3] 本人保护：不能修改角色、停用或删除自己的账号', async () => {
    installApi({
      users: [adminUser({ email: 'admin@example.com', id: '1', role: 'ADMIN', username: 'admin' })]
    });
    renderPage('1');
    await screen.findByText('admin');

    fireEvent.click(screen.getByRole('button', { name: '查看' }));
    const drawer = await screen.findByRole('dialog');

    expect(within(drawer).getByRole('combobox', { name: '用户角色' })).toBeDisabled();
    expect(within(drawer).getByRole('button', { name: '停用账号' })).toBeDisabled();
    expect(within(drawer).getByRole('button', { name: '删除账号' })).toBeDisabled();
    expect(within(drawer).getByText('不能修改、停用或删除自己的账号。')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: '重置密码' })).not.toBeDisabled();
  });

  it('[AC-3] 最后管理员保护：活跃管理员仅 1 人时禁用降级/停用/删除', async () => {
    installApi({
      activeAdminTotal: 1,
      users: [adminUser({ email: 'admin@example.com', id: '1', role: 'ADMIN', username: 'admin' })]
    });
    renderPage('2');
    await screen.findByText('admin');

    fireEvent.click(screen.getByRole('button', { name: '查看' }));
    const drawer = await screen.findByRole('dialog');
    expect(
      await within(drawer).findByText('这是最后一个管理员，不能降级、停用或删除。')
    ).toBeInTheDocument();
    expect(within(drawer).getByRole('combobox', { name: '用户角色' })).toBeDisabled();
    expect(within(drawer).getByRole('button', { name: '停用账号' })).toBeDisabled();
    expect(within(drawer).getByRole('button', { name: '删除账号' })).toBeDisabled();
  });

  it('[AC-3] 管理员计数未完成或失败时不冒充已知数字：禁用危险操作并可重试', async () => {
    let rejectCount!: (error: Error) => void;
    let countCalls = 0;
    installApi({
      users: [adminUser({ email: 'admin@example.com', id: '1', role: 'ADMIN', username: 'admin' })],
      overrides: {
        'GET /admin/users': config => {
          const params = (config.params ?? {}) as Record<string, unknown>;
          if (params.role === 'ADMIN' && params.status === 'active' && params.size === 1) {
            countCalls += 1;
            if (countCalls === 1) {
              return new Promise((_, reject) => {
                rejectCount = reject;
              });
            }
            return pageOf([], { page: 1, size: 1, total: 2, totalPages: 1 });
          }
          return pageOf([adminUser({ email: 'admin@example.com', id: '1', role: 'ADMIN', username: 'admin' })], {
            page: 1,
            size: 10,
            total: 1,
            totalPages: 1
          });
        }
      }
    });
    renderPage('2');
    await screen.findByText('admin');

    fireEvent.click(screen.getByRole('button', { name: '查看' }));
    const drawer = await screen.findByRole('dialog');
    expect(
      within(drawer).getByText('正在确认管理员数量，暂不能降级、停用或删除。')
    ).toBeInTheDocument();
    expect(within(drawer).getByRole('combobox', { name: '用户角色' })).toBeDisabled();
    expect(within(drawer).getByRole('button', { name: '停用账号' })).toBeDisabled();
    expect(within(drawer).getByRole('button', { name: '删除账号' })).toBeDisabled();

    await waitFor(() => expect(rejectCount).toBeDefined());
    rejectCount(new Error('计数失败'));

    expect(await within(drawer).findByText('管理员数量加载失败')).toBeInTheDocument();
    expect(within(drawer).getByText('计数失败')).toBeInTheDocument();
    expect(
      within(drawer).getByText('无法确认管理员数量，已暂时禁用降级、停用或删除。')
    ).toBeInTheDocument();
    expect(within(drawer).getByRole('combobox', { name: '用户角色' })).toBeDisabled();

    fireEvent.click(within(drawer).getByRole('button', { name: /^重\s*试$/ }));
    await waitFor(() => {
      expect(within(drawer).queryByText('管理员数量加载失败')).not.toBeInTheDocument();
      expect(within(drawer).getByRole('combobox', { name: '用户角色' })).not.toBeDisabled();
      expect(within(drawer).getByRole('button', { name: '停用账号' })).not.toBeDisabled();
      expect(within(drawer).getByRole('button', { name: '删除账号' })).not.toBeDisabled();
    });
  });
});
