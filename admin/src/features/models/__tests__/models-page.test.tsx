import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { showErrorMessage, showSuccessMessage } from '@/config';
import { modelsQueryKeys } from '@/features/models/components/model-constants';
import ModelsPage from '@/features/models/models-page';
import type { LlmConfig, LlmProvider, LlmUsage, PromptVersion } from '@/service/api/llm';
import { request } from '@/service/request';

vi.mock('@/service/request', () => ({ request: vi.fn() }));
vi.mock('@/config', () => ({
  showConfirmModal: vi.fn(),
  showErrorMessage: vi.fn(),
  showInfoMessage: vi.fn(),
  showSuccessMessage: vi.fn(),
  showWarningMessage: vi.fn()
}));

const mockedRequest = vi.mocked(request);
const mockedShowError = vi.mocked(showErrorMessage);
const mockedShowSuccess = vi.mocked(showSuccessMessage);

type PromptName = PromptVersion['name'];

interface RawPrompt extends Omit<PromptVersion, 'id'> {
  id: number;
}

interface MockRequestConfig {
  data?: Record<string, unknown>;
  method?: string;
  params?: Record<string, unknown>;
  url: string;
}

const LEGACY_CONFIG: LlmConfig = {
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  credentialsComplete: true,
  enabled: true,
  hasKey: true,
  keyLast4: null,
  model: 'glm-4.7',
  monthlyBudgetCny: null,
  pricing: null,
  protocol: 'openai-chat',
  providerId: 'legacy',
  source: 'env'
};

const DIRECTORY_CONFIG: LlmConfig = {
  ...LEGACY_CONFIG,
  baseUrl: 'http://127.0.0.1:47860/gateway/zcode',
  hasKey: false,
  model: 'glm-5.3',
  protocol: 'anthropic-messages',
  providerId: 'zcode-gateway'
};

const ZCODE_GATEWAY: LlmProvider = {
  active: true,
  baseUrl: 'http://127.0.0.1:47860/gateway/zcode',
  hasKey: false,
  id: 'zcode-gateway',
  keyLast4: null,
  model: 'glm-5.3',
  name: 'ZCode 网关',
  protocol: 'anthropic-messages'
};

const ZHIPU: LlmProvider = {
  active: false,
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  hasKey: true,
  id: 'zhipu',
  keyLast4: null,
  model: 'glm-4.7',
  name: '智谱直连',
  protocol: 'openai-chat'
};

const STORED_PROVIDER: LlmProvider = {
  active: true,
  baseUrl: 'https://api.example.com/v4',
  hasKey: true,
  id: 'stored-prov',
  keyLast4: '8811',
  model: 'glm-4.7',
  name: '入库密钥条目',
  protocol: 'openai-chat'
};

const MISSING_KEY_PROVIDER: LlmProvider = {
  active: false,
  baseUrl: 'https://api.example.com/v4',
  hasKey: false,
  id: 'missing-key',
  keyLast4: null,
  model: 'glm-4.7',
  name: '缺密钥条目',
  protocol: 'openai-chat'
};

const USAGE_WARN: LlmUsage = {
  budgetCny: 100,
  byScene: {
    appeal: { calls: 0, costMicroCny: 0, tokens: 0 },
    'custom-scene': { calls: 1, costMicroCny: 500_000, tokens: 100 },
    review: { calls: 12, costMicroCny: 4_300_000, tokens: 9000 },
    'tutor-ask': { calls: 34, costMicroCny: 8_200_000, tokens: 15420 }
  },
  monthUtc: '2026-11',
  percent: 83,
  spentCny: 82.5,
  status: 'WARN'
};

const USAGE_UNSET: LlmUsage = {
  ...USAGE_WARN,
  budgetCny: null,
  percent: null,
  status: 'UNSET'
};

const DEFAULT_PROMPTS: RawPrompt[] = [
  {
    content:
      '你是「译练」的题目答疑助手，面向中文母语者的中译英刻意练习。请遵守：\n1. 只回答与给出的句子、考点、批注有关的问题；',
    createdAt: '2026-11-06T00:00:00Z',
    id: 1,
    label: 'ACTIVE',
    name: 'ask',
    version: 1
  },
  {
    content:
      '你是「译练」的中译英批改复核模型，面向中文母语者的刻意练习。请遵守：\n1. 综合参考译文、语块答案结构与本地批注，重新打一个 0–100 的整数分；',
    createdAt: '2026-11-06T00:00:00Z',
    id: 2,
    label: 'ACTIVE',
    name: 'review',
    version: 1
  },
  {
    content:
      '你是「译练」的申诉初裁模型，面向中文母语者的中译英刻意练习。请遵守：\n1. 综合题目中文、语块参考答案、用户提交与本地批注，判断申诉主张是否成立；',
    createdAt: '2026-11-06T00:00:00Z',
    id: 3,
    label: 'ACTIVE',
    name: 'appeal',
    version: 1
  }
];

const CANDIDATE_PROMPTS: RawPrompt[] = [
  ...DEFAULT_PROMPTS,
  {
    content: '复核提示词 v2 候选正文\n第二行',
    createdAt: '2026-11-18T08:00:00Z',
    id: 4,
    label: 'CANDIDATE',
    name: 'review',
    version: 2
  }
];

interface MockCounts {
  configGets: number;
  promptGets: number;
  providerGets: number;
  usageGets: number;
}

interface MockOptions {
  config?: LlmConfig;
  configErrorMessage?: string;
  configPutError?: string;
  failConfigGets?: number;
  failPromptGets?: number;
  failProviderGets?: number;
  failUsageGets?: number;
  pendingConfig?: boolean;
  pendingPrompts?: boolean;
  pendingUsage?: boolean;
  promptActivateError?: string;
  promptErrorMessage?: string;
  promptPostError?: string;
  prompts?: RawPrompt[];
  providerActivateError?: string;
  providerDeleteError?: string;
  providerErrorMessage?: string;
  providerPostError?: string;
  providers?: LlmProvider[];
  providerUpdateError?: string;
  usage?: LlmUsage;
  usageErrorMessage?: string;
}

interface MockState {
  config: LlmConfig;
  counts: MockCounts;
  options: MockOptions;
  prompts: RawPrompt[];
  providers: LlmProvider[];
  usage: LlmUsage;
}

function applyConfigPut(state: MockState, body: Record<string, unknown>) {
  const current = state.config;
  const directoryActive = state.providers.some(provider => provider.active);
  const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : current.baseUrl;
  const model = typeof body.model === 'string' ? body.model : current.model;
  const apiKeyGiven = typeof body.apiKey === 'string' && body.apiKey !== '';
  const clearKey = body.clearKey === true;
  let monthlyBudgetCny: number | null = null;
  if (typeof body.monthlyBudgetCny === 'number') {
    monthlyBudgetCny = body.monthlyBudgetCny;
  }
  let pricing: LlmConfig['pricing'] = null;
  if (body.pricing && typeof body.pricing === 'object') {
    const entries = Object.keys(body.pricing);
    pricing = entries.length > 0 ? (body.pricing as LlmConfig['pricing']) : null;
  }
  let source: LlmConfig['source'] = 'env';
  if (!directoryActive && (baseUrl !== '' || model !== '')) {
    source = 'custom';
  }
  let hasKey = current.hasKey;
  let keyLast4 = current.keyLast4;
  if (apiKeyGiven) {
    hasKey = true;
    keyLast4 = String(body.apiKey).slice(-4);
  } else if (clearKey) {
    hasKey = false;
    keyLast4 = null;
  }
  state.config = {
    ...current,
    baseUrl,
    enabled: Boolean(body.enabled),
    hasKey,
    keyLast4,
    model,
    monthlyBudgetCny,
    pricing,
    source
  };
}

function handleConfigRequest(state: MockState, method: string, cfg: MockRequestConfig) {
  const { options } = state;
  if (method === 'GET') {
    state.counts.configGets += 1;
    if (state.counts.configGets <= (options.failConfigGets ?? 0)) {
      throw new Error(options.configErrorMessage ?? '配置加载失败');
    }
    if (options.pendingConfig) {
      return new Promise(() => {});
    }
    return { ...state.config };
  }
  if (method !== 'PUT') {
    throw new Error(`unexpected config method: ${method}`);
  }
  if (options.configPutError) {
    throw new Error(options.configPutError);
  }
  applyConfigPut(state, cfg.data ?? {});
  return { ...state.config };
}

function handleProviderCollectionRequest(state: MockState, method: string, cfg: MockRequestConfig) {
  const { options } = state;
  if (method === 'GET') {
    state.counts.providerGets += 1;
    if (state.counts.providerGets <= (options.failProviderGets ?? 0)) {
      throw new Error(options.providerErrorMessage ?? '目录加载失败');
    }
    return { items: state.providers.map(provider => ({ ...provider })) };
  }
  if (method !== 'POST') {
    throw new Error(`unexpected provider collection method: ${method}`);
  }
  if (options.providerPostError) {
    throw new Error(options.providerPostError);
  }
  const body = cfg.data ?? {};
  const apiKey = typeof body.apiKey === 'string' && body.apiKey !== '' ? body.apiKey : null;
  const created: LlmProvider = {
    active: false,
    baseUrl: String(body.baseUrl),
    hasKey: apiKey !== null,
    id: String(body.id),
    keyLast4: apiKey ? apiKey.slice(-4) : null,
    model: String(body.model),
    name: String(body.name),
    protocol: body.protocol as LlmProvider['protocol']
  };
  state.providers = [...state.providers, created];
  return { ...created };
}

function handleProviderActivate(state: MockState, id: string) {
  if (state.options.providerActivateError) {
    throw new Error(state.options.providerActivateError);
  }
  state.providers = state.providers.map(provider => ({
    ...provider,
    active: provider.id === id
  }));
  const target = state.providers.find(provider => provider.id === id);
  if (!target) {
    throw new Error('provider 不存在');
  }
  return { ...target };
}

function handleProviderUpdate(state: MockState, id: string, cfg: MockRequestConfig) {
  if (state.options.providerUpdateError) {
    throw new Error(state.options.providerUpdateError);
  }
  const body = cfg.data ?? {};
  const current = state.providers.find(provider => provider.id === id);
  if (!current) {
    throw new Error('provider 不存在');
  }
  const apiKey = typeof body.apiKey === 'string' && body.apiKey !== '' ? body.apiKey : null;
  const updated: LlmProvider = {
    ...current,
    baseUrl: String(body.baseUrl),
    hasKey: apiKey !== null ? true : current.hasKey,
    keyLast4: apiKey ? apiKey.slice(-4) : current.keyLast4,
    model: String(body.model),
    name: String(body.name),
    protocol: body.protocol as LlmProvider['protocol']
  };
  state.providers = state.providers.map(provider =>
    provider.id === id ? updated : provider
  );
  return { ...updated };
}

function handleProviderItemRequest(state: MockState, method: string, cfg: MockRequestConfig) {
  const match = cfg.url.match(/^\/admin\/llm\/providers\/([^/]+)(\/activate)?$/u);
  if (!match) {
    throw new Error(`unexpected provider url: ${cfg.url}`);
  }
  const id = decodeURIComponent(match[1] ?? '');
  if (method === 'PUT' && match[2]) {
    return handleProviderActivate(state, id);
  }
  if (method === 'PUT') {
    return handleProviderUpdate(state, id, cfg);
  }
  if (method === 'DELETE') {
    if (state.options.providerDeleteError) {
      throw new Error(state.options.providerDeleteError);
    }
    state.providers = state.providers.filter(provider => provider.id !== id);
    return null;
  }
  throw new Error(`unexpected provider item method: ${method}`);
}

function handleUsageRequest(state: MockState) {
  const { options } = state;
  state.counts.usageGets += 1;
  if (state.counts.usageGets <= (options.failUsageGets ?? 0)) {
    throw new Error(options.usageErrorMessage ?? '用量加载失败');
  }
  if (options.pendingUsage) {
    return new Promise(() => {});
  }
  return { ...state.usage, byScene: { ...state.usage.byScene } };
}

function handlePromptCollectionRequest(state: MockState, method: string, cfg: MockRequestConfig) {
  const { options } = state;
  if (method === 'GET') {
    state.counts.promptGets += 1;
    if (state.counts.promptGets <= (options.failPromptGets ?? 0)) {
      throw new Error(options.promptErrorMessage ?? 'Prompt 加载失败');
    }
    if (options.pendingPrompts) {
      return new Promise(() => {});
    }
    const items = state.prompts.map(prompt => ({ ...prompt }));
    return {
      hasNext: false,
      items,
      page: 1,
      size: 100,
      total: items.length,
      totalPages: items.length === 0 ? 0 : 1
    };
  }
  if (method !== 'POST') {
    throw new Error(`unexpected prompt collection method: ${method}`);
  }
  if (options.promptPostError) {
    throw new Error(options.promptPostError);
  }
  const body = cfg.data ?? {};
  const name = body.name as PromptName;
  const content = String(body.content);
  const nextVersion =
    state.prompts
      .filter(prompt => prompt.name === name)
      .reduce((max, prompt) => Math.max(max, prompt.version), 0) + 1;
  const created: RawPrompt = {
    content,
    createdAt: '2026-12-01T08:00:00Z',
    id: 100 + state.prompts.length,
    label: 'CANDIDATE',
    name,
    version: nextVersion
  };
  state.prompts = [...state.prompts, created];
  return { ...created };
}

function handlePromptActivateRequest(state: MockState, method: string, url: string) {
  if (method !== 'POST') {
    throw new Error(`unexpected prompt activation method: ${method}`);
  }
  if (state.options.promptActivateError) {
    throw new Error(state.options.promptActivateError);
  }
  const match = url.match(/^\/admin\/prompts\/([^/]+)\/activate$/u);
  if (!match) {
    throw new Error(`unexpected prompt url: ${url}`);
  }
  const id = decodeURIComponent(match[1] ?? '');
  const target = state.prompts.find(prompt => String(prompt.id) === id);
  if (!target) {
    throw new Error('请求的资源不存在');
  }
  state.prompts = state.prompts.map(prompt => {
    if (prompt.name !== target.name) {
      return prompt;
    }
    return {
      ...prompt,
      label: prompt.id === target.id ? ('ACTIVE' as const) : ('CANDIDATE' as const)
    };
  });
  return { ...target, label: 'ACTIVE' };
}

function installLlmMock(options: MockOptions = {}): MockState {
  const state: MockState = {
    config: { ...(options.config ?? LEGACY_CONFIG) },
    counts: { configGets: 0, promptGets: 0, providerGets: 0, usageGets: 0 },
    options,
    prompts: (options.prompts ?? DEFAULT_PROMPTS).map(prompt => ({ ...prompt })),
    providers: (options.providers ?? []).map(provider => ({ ...provider })),
    usage: options.usage ?? USAGE_UNSET
  };
  mockedRequest.mockImplementation(async rawConfig => {
    const cfg = rawConfig as unknown as MockRequestConfig;
    const method = cfg.method ?? 'GET';
    if (cfg.url === '/admin/llm/config') {
      return handleConfigRequest(state, method, cfg);
    }
    if (cfg.url === '/admin/llm/providers') {
      return handleProviderCollectionRequest(state, method, cfg);
    }
    if (cfg.url === '/admin/llm/usage') {
      return handleUsageRequest(state);
    }
    if (cfg.url.startsWith('/admin/llm/providers/')) {
      return handleProviderItemRequest(state, method, cfg);
    }
    if (cfg.url === '/admin/prompts') {
      return handlePromptCollectionRequest(state, method, cfg);
    }
    if (cfg.url.startsWith('/admin/prompts/')) {
      return handlePromptActivateRequest(state, method, cfg.url);
    }
    throw new Error(`unexpected request: ${method} ${cfg.url}`);
  });
  return state;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <ModelsPage />
    </QueryClientProvider>
  );
  return { client, ...view };
}

function requestConfigs(): MockRequestConfig[] {
  return mockedRequest.mock.calls.map(call => call[0] as unknown as MockRequestConfig);
}

function requestsTo(url: string, method = 'GET'): MockRequestConfig[] {
  return requestConfigs().filter(
    cfg => cfg.url === url && (cfg.method ?? 'GET') === method
  );
}

function configPutBodies(): Record<string, unknown>[] {
  return requestsTo('/admin/llm/config', 'PUT').map(cfg => cfg.data ?? {});
}

async function selectAntdOption(label: string, optionText: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  fireEvent.click(
    await screen.findByText(optionText, { selector: '.ant-select-item-option-content' })
  );
}

async function fillProviderForm(values: {
  apiKey?: string;
  baseUrl: string;
  id: string;
  model: string;
  name: string;
}) {
  fireEvent.change(screen.getByLabelText('ID'), { target: { value: values.id } });
  fireEvent.change(screen.getByLabelText('名称'), { target: { value: values.name } });
  fireEvent.change(screen.getByLabelText('端点 Base URL'), {
    target: { value: values.baseUrl }
  });
  fireEvent.change(screen.getByLabelText('模型名'), { target: { value: values.model } });
  if (values.apiKey !== undefined) {
    fireEvent.change(screen.getByLabelText('API 密钥'), { target: { value: values.apiKey } });
  }
}

describe('ModelsPage 配置与区块加载', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    mockedShowError.mockReset();
    mockedShowSuccess.mockReset();
  });

  it('[AC-7] 整页加载态：配置与目录未返回前显示加载指示', async () => {
    installLlmMock({ pendingConfig: true });
    renderPage();
    expect(await screen.findByText('模型')).toBeInTheDocument();
    expect(document.querySelector('.ant-spin')).not.toBeNull();
  });

  it('[AC-7] 区块独立加载态：用量与 Prompt 加载中不妨碍配置卡渲染', async () => {
    installLlmMock({ pendingPrompts: true, pendingUsage: true });
    renderPage();
    expect(await screen.findByLabelText('当前模型')).toHaveValue('glm-4.7');
    expect(screen.getByText('Prompt 加载中…')).toBeInTheDocument();
    expect(screen.getByText('用量加载中…')).toBeInTheDocument();
  });

  it('[AC-7] 配置加载失败：整页 PageError，重试后恢复', async () => {
    const state = installLlmMock({
      configErrorMessage: '配置服务不可用',
      failConfigGets: 1
    });
    renderPage();
    expect(await screen.findByText('模型配置加载失败')).toBeInTheDocument();
    expect(screen.getByText('配置服务不可用')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^重\s*试$/u }));
    expect(await screen.findByLabelText('当前模型')).toHaveValue('glm-4.7');
    expect(state.counts.configGets).toBe(2);
  });

  it('[AC-7] Provider 目录加载失败：整页 PageError，重试后恢复', async () => {
    const state = installLlmMock({
      failProviderGets: 1,
      providerErrorMessage: '目录服务不可用',
      providers: [ZHIPU]
    });
    renderPage();
    expect(await screen.findByText('Provider 目录加载失败')).toBeInTheDocument();
    expect(screen.getByText('目录服务不可用')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^重\s*试$/u }));
    expect(await screen.findByText('智谱直连')).toBeInTheDocument();
    expect(state.counts.providerGets).toBe(2);
  });
});

describe('ModelsPage 答疑 LLM 配置卡', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    mockedShowError.mockReset();
    mockedShowSuccess.mockReset();
  });

  it('[AC-7] legacy 卡渲染：来源、凭证、当前模型与端点、答疑关联及写-only 密钥提示', async () => {
    installLlmMock({
      config: { ...LEGACY_CONFIG, keyLast4: '8811', source: 'custom' },
      providers: []
    });
    renderPage();
    const modelInput = await screen.findByLabelText('当前模型');
    expect(modelInput).toHaveValue('glm-4.7');
    expect(screen.getByLabelText('生效端点')).toHaveValue(LEGACY_CONFIG.baseUrl);
    expect(screen.getByText('自定义')).toBeInTheDocument();
    expect(screen.getByText('已配置')).toBeInTheDocument();
    expect(screen.getByText('运行中')).toBeInTheDocument();
    expect(screen.getAllByText('启用中').length).toBeGreaterThanOrEqual(2);
    const keyInput = screen.getByLabelText('答疑 API 密钥');
    expect(keyInput).toHaveAttribute('type', 'password');
    expect(keyInput).toHaveValue('');
    expect(screen.getByText(/已存密钥尾号 ••••8811（不回显）/u)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '停用答疑' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '保存答疑配置' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '重置为环境默认' })).toBeEnabled();
  });

  it('[AC-7] 目录激活态：来源标签、只读模型端点、无 legacy 输入与保存重置按钮', async () => {
    installLlmMock({
      config: DIRECTORY_CONFIG,
      providers: [ZCODE_GATEWAY, ZHIPU]
    });
    renderPage();
    expect(await screen.findByText('ZCode 网关')).toBeInTheDocument();
    expect(screen.getByText('目录')).toBeInTheDocument();
    expect(screen.getByText('运行中')).toBeInTheDocument();
    expect(screen.getByText('已配置')).toBeInTheDocument();
    expect(screen.getByText('glm-5.3')).toBeInTheDocument();
    expect(screen.getByText(/在上方 provider 卡「编辑」抽屉中修改/u)).toBeInTheDocument();
    expect(screen.queryByLabelText('当前模型')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('生效端点')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('答疑 API 密钥')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '保存答疑配置' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '重置为环境默认' })).not.toBeInTheDocument();
    expect(
      screen.getByText(/数据源：ZCode 网关（anthropic-messages）/u)
    ).toBeInTheDocument();
  });

  it('[AC-7] 缺凭证指引：legacy 两件套与目录 provider 动态环境变量按形态展示', async () => {
    installLlmMock({
      config: {
        ...LEGACY_CONFIG,
        credentialsComplete: false,
        enabled: true,
        hasKey: false,
        providerId: 'legacy'
      },
      providers: []
    });
    const first = renderPage();
    expect((await screen.findAllByText(/YILIAN_LLM_BASE_URL/u)).length).toBeGreaterThanOrEqual(
      1
    );
    expect(screen.getAllByText(/YILIAN_LLM_API_KEY/u).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('未生效（缺凭证）')).toHaveLength(2);
    expect(screen.getByText(/开关已开启但未生效/u)).toBeInTheDocument();
    expect(screen.getByText(/尚未配置模型凭证/u)).toBeInTheDocument();
    first.unmount();

    installLlmMock({
      config: {
        ...LEGACY_CONFIG,
        credentialsComplete: false,
        enabled: true,
        hasKey: false,
        providerId: 'zhipu',
        protocol: 'openai-chat'
      },
      providers: [{ ...ZHIPU, active: true }]
    });
    renderPage();
    expect(await screen.findByText('智谱直连')).toBeInTheDocument();
    expect(screen.getByText(/YILIAN_LLM_KEY_ZHIPU/u)).toBeInTheDocument();
    expect(screen.getByText(/激活的 provider「zhipu」凭证不齐/u)).toBeInTheDocument();
    expect(screen.getAllByText('未生效（缺凭证）')).toHaveLength(2);
  });

  it('[AC-7] legacy 启停：携带表单端点/模型并透传预算与定价', async () => {
    const state = installLlmMock({
      config: {
        ...LEGACY_CONFIG,
        monthlyBudgetCny: 100,
        pricing: { 'glm-4.7': { inputPerMillionCny: 2, outputPerMillionCny: 8 } }
      },
      providers: []
    });
    renderPage();
    await screen.findByLabelText('当前模型');
    fireEvent.change(screen.getByLabelText('当前模型'), {
      target: { value: ' glm-5.3-flash ' }
    });
    fireEvent.change(screen.getByLabelText('生效端点'), {
      target: { value: ' http://10.0.0.8:8080/v4 ' }
    });
    fireEvent.click(screen.getByRole('button', { name: '停用答疑' }));

    await waitFor(() => expect(configPutBodies()).toHaveLength(1));
    expect(configPutBodies()[0]).toEqual({
      baseUrl: 'http://10.0.0.8:8080/v4',
      enabled: false,
      model: 'glm-5.3-flash',
      monthlyBudgetCny: 100,
      pricing: { 'glm-4.7': { inputPerMillionCny: 2, outputPerMillionCny: 8 } }
    });
    expect(configPutBodies()[0]).not.toHaveProperty('apiKey');
    expect(mockedShowSuccess).toHaveBeenCalledWith('答疑已停用，入口随之隐藏');
    expect(await screen.findByRole('button', { name: '启用答疑' })).toBeEnabled();
    expect(state.counts.configGets).toBeGreaterThanOrEqual(2);
  });

  it('[AC-7] 目录启停：不携带 baseUrl/model，仅透传 enabled 与预算定价', async () => {
    installLlmMock({
      config: {
        ...DIRECTORY_CONFIG,
        monthlyBudgetCny: 100,
        pricing: { 'glm-5.3': { inputPerMillionCny: 3, outputPerMillionCny: 9 } }
      },
      providers: [ZCODE_GATEWAY, ZHIPU]
    });
    renderPage();
    await screen.findByText('ZCode 网关');
    fireEvent.click(screen.getByRole('button', { name: '停用答疑' }));

    await waitFor(() => expect(configPutBodies()).toHaveLength(1));
    expect(configPutBodies()[0]).toEqual({
      enabled: false,
      monthlyBudgetCny: 100,
      pricing: { 'glm-5.3': { inputPerMillionCny: 3, outputPerMillionCny: 9 } }
    });
    expect(configPutBodies()[0]).not.toHaveProperty('baseUrl');
    expect(configPutBodies()[0]).not.toHaveProperty('model');
    expect(await screen.findByRole('button', { name: '启用答疑' })).toBeEnabled();
  });

  it('[AC-7] 启停失败：后端文案透出，开关状态不翻转', async () => {
    const state = installLlmMock({
      config: {
        ...LEGACY_CONFIG,
        baseUrl: '',
        credentialsComplete: false,
        enabled: false,
        hasKey: false,
        protocol: null,
        providerId: null
      },
      configPutError: '尚未配置 YILIAN_LLM_BASE_URL / YILIAN_LLM_API_KEY，无法开启答疑',
      providers: []
    });
    renderPage();
    await screen.findByLabelText('当前模型');
    fireEvent.click(screen.getByRole('button', { name: '启用答疑' }));

    await waitFor(() =>
      expect(mockedShowError).toHaveBeenLastCalledWith(
        '尚未配置 YILIAN_LLM_BASE_URL / YILIAN_LLM_API_KEY，无法开启答疑'
      )
    );
    expect(screen.getByRole('button', { name: '启用答疑' })).toBeEnabled();
    expect(state.counts.configGets).toBe(1);
  });

  it('[AC-7] 保存 legacy 配置：携带 trim 后的端点/模型与非空密钥，成功后清空密钥且不回显', async () => {
    const state = installLlmMock({ providers: [] });
    renderPage();
    await screen.findByLabelText('当前模型');
    fireEvent.change(screen.getByLabelText('当前模型'), {
      target: { value: ' glm-5.3-flash ' }
    });
    fireEvent.change(screen.getByLabelText('生效端点'), {
      target: { value: ' http://10.0.0.8:8080/v4 ' }
    });
    fireEvent.change(screen.getByLabelText('答疑 API 密钥'), {
      target: { value: '  sk-new-secret-1234  ' }
    });
    fireEvent.click(screen.getByRole('button', { name: '保存答疑配置' }));

    await waitFor(() => expect(configPutBodies()).toHaveLength(1));
    expect(configPutBodies()[0]).toEqual({
      apiKey: 'sk-new-secret-1234',
      baseUrl: 'http://10.0.0.8:8080/v4',
      enabled: true,
      model: 'glm-5.3-flash'
    });
    expect(configPutBodies()[0]).not.toHaveProperty('monthlyBudgetCny');
    expect(configPutBodies()[0]).not.toHaveProperty('pricing');
    await waitFor(() =>
      expect(mockedShowSuccess).toHaveBeenCalledWith('答疑配置已保存并即时生效')
    );
    await waitFor(() => expect(screen.getByLabelText('答疑 API 密钥')).toHaveValue(''));
    expect(screen.getByLabelText('当前模型')).toHaveValue('glm-5.3-flash');
    expect(await screen.findByText('自定义')).toBeInTheDocument();
    expect(screen.getByText(/已存密钥尾号 ••••1234/u)).toBeInTheDocument();
    expect(screen.queryByText(/sk-new-secret-1234/u)).not.toBeInTheDocument();
    expect(localStorage.getItem('apiKey')).toBeNull();
    expect(sessionStorage.getItem('apiKey')).toBeNull();
    expect(state.config.keyLast4).toBe('1234');
  });

  it('[AC-7] 保存 legacy 配置留空密钥不发送 apiKey；失败时保留用户输入', async () => {
    const state = installLlmMock({ providers: [] });
    const first = renderPage();
    await screen.findByLabelText('当前模型');
    fireEvent.click(screen.getByRole('button', { name: '保存答疑配置' }));
    await waitFor(() => expect(configPutBodies()).toHaveLength(1));
    expect(configPutBodies()[0]).not.toHaveProperty('apiKey');
    expect(state.config.hasKey).toBe(true);
    first.unmount();

    installLlmMock({
      config: { ...LEGACY_CONFIG, keyLast4: '8811', source: 'custom' },
      configPutError: '保存失败：端点不可达',
      providers: []
    });
    renderPage();
    expect(await screen.findByLabelText('当前模型')).toHaveValue('glm-4.7');
    fireEvent.change(screen.getByLabelText('当前模型'), { target: { value: 'glm-keep' } });
    fireEvent.click(screen.getByRole('button', { name: '保存答疑配置' }));
    await waitFor(() =>
      expect(mockedShowError).toHaveBeenLastCalledWith('保存失败：端点不可达')
    );
    expect(screen.getByLabelText('当前模型')).toHaveValue('glm-keep');
  });

  it('[AC-7] 重置为环境默认：确认后发送空 baseUrl/model 与 clearKey，保留 enabled 并透传预算定价', async () => {
    installLlmMock({
      config: {
        ...LEGACY_CONFIG,
        enabled: true,
        keyLast4: '8811',
        monthlyBudgetCny: 50,
        pricing: { 'glm-4.7': { inputPerMillionCny: 2, outputPerMillionCny: 8 } },
        source: 'custom'
      },
      providers: []
    });
    renderPage();
    await screen.findByText('自定义');
    fireEvent.click(screen.getByRole('button', { name: '重置为环境默认' }));
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/清除端点与模型的覆盖值/u);
    expect(dialog).toHaveTextContent(/答疑开关保持不变/u);
    fireEvent.click(within(dialog).getByRole('button', { name: /^取\s*消$/u }));
    expect(configPutBodies()).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: '重置为环境默认' }));
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^重\s*置$/u }));
    await waitFor(() => expect(configPutBodies()).toHaveLength(1));
    expect(configPutBodies()[0]).toEqual({
      baseUrl: '',
      clearKey: true,
      enabled: true,
      model: '',
      monthlyBudgetCny: 50,
      pricing: { 'glm-4.7': { inputPerMillionCny: 2, outputPerMillionCny: 8 } }
    });
    await waitFor(() =>
      expect(mockedShowSuccess).toHaveBeenCalledWith(
        '答疑配置已保存，端点与模型回退环境变量'
      )
    );
    expect(await screen.findByText('环境变量')).toBeInTheDocument();
    expect(screen.queryByText('自定义')).not.toBeInTheDocument();
  });

  it('[AC-7] dirty 守卫：非 dirty 时随配置同步，用户编辑后外部更新不覆盖输入', async () => {
    installLlmMock({ providers: [] });
    const { client } = renderPage();
    await screen.findByLabelText('当前模型');
    client.setQueryData(modelsQueryKeys.config, {
      ...LEGACY_CONFIG,
      model: 'glm-synced',
      monthlyBudgetCny: 12
    });
    await waitFor(() => expect(screen.getByLabelText('当前模型')).toHaveValue('glm-synced'));
    expect(screen.getByLabelText('月度预算（元）')).toHaveValue('12');

    fireEvent.change(screen.getByLabelText('当前模型'), { target: { value: 'glm-user' } });
    fireEvent.change(screen.getByLabelText('月度预算（元）'), { target: { value: '77' } });
    client.setQueryData(modelsQueryKeys.config, {
      ...LEGACY_CONFIG,
      model: 'glm-external',
      monthlyBudgetCny: 99
    });
    await waitFor(() => expect(screen.getByLabelText('当前模型')).toHaveValue('glm-user'));
    expect(screen.getByLabelText('月度预算（元）')).toHaveValue('77');
  });
});

describe('ModelsPage Provider 目录', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    mockedShowError.mockReset();
    mockedShowSuccess.mockReset();
  });

  it('[AC-7] 空目录：展示 legacy 环境变量直配说明且无激活按钮', async () => {
    installLlmMock({ providers: [] });
    renderPage();
    expect(
      await screen.findByText('环境变量直配（legacy 单 provider）')
    ).toBeInTheDocument();
    expect(screen.getByText(/目录为空时的回退形态/u)).toBeInTheDocument();
    expect(screen.getByText(/新增 provider 并激活后由目录接管/u)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^激活 provider/u })).toBeNull();
    expect(screen.getByRole('button', { name: '新增 provider' })).toBeEnabled();
  });

  it('[AC-7] 卡片列表：协议、key 状态与 last4、激活态、端点模型及 AI 功能数据源联动', async () => {
    installLlmMock({
      config: DIRECTORY_CONFIG,
      providers: [ZCODE_GATEWAY, STORED_PROVIDER, ZHIPU, MISSING_KEY_PROVIDER]
    });
    renderPage();
    await screen.findByText('ZCode 网关');
    expect(screen.getAllByText('anthropic-messages').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('无需 Key')).toBeInTheDocument();
    expect(screen.getAllByText('有 Key')).toHaveLength(2);
    expect(screen.getByText('缺 Key')).toBeInTheDocument();
    const storedCard = screen.getByLabelText('provider stored-prov');
    expect(storedCard.textContent).toContain('尾号 ••••8811');
    expect(storedCard.textContent).toContain('https://api.example.com/v4');
    const zhipuCard = screen.getByLabelText('provider zhipu');
    expect(zhipuCard.textContent).not.toContain('尾号');
    expect(zhipuCard.textContent).toContain('glm-4.7');
    const zcodeCard = screen.getByLabelText('provider zcode-gateway');
    expect(zcodeCard.textContent).toContain('激活中');
    expect(screen.queryByRole('button', { name: '激活 provider zcode-gateway' })).toBeNull();
    expect(screen.getByRole('button', { name: '激活 provider zhipu' })).toBeEnabled();
    expect(
      screen.getByText(/数据源：ZCode 网关（anthropic-messages）/u)
    ).toBeInTheDocument();
  });

  it('[AC-7] 新增 Provider：必填/协议/id 校验通过后 POST 元数据（无 apiKey 字段）并刷新目录', async () => {
    const state = installLlmMock({ providers: [] });
    renderPage();
    await screen.findByText('环境变量直配（legacy 单 provider）');
    fireEvent.click(screen.getByRole('button', { name: '新增 provider' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('ID')).toHaveValue('');
    expect(within(dialog).getByLabelText('名称')).toHaveValue('');
    expect(within(dialog).getByLabelText('端点 Base URL')).toHaveValue('');
    expect(within(dialog).getByLabelText('模型名')).toHaveValue('');
    expect(within(dialog).getByText('请选择协议')).toBeInTheDocument();
    const saveButton = within(dialog).getByRole('button', { name: /^保\s*存$/u });

    fireEvent.click(saveButton);
    expect(mockedShowError).toHaveBeenLastCalledWith('id、名称、端点与模型名均为必填');
    expect(requestsTo('/admin/llm/providers', 'POST')).toHaveLength(0);

    await fillProviderForm({
      baseUrl: 'https://x',
      id: 'Bad_ID',
      model: 'glm-4.7',
      name: '新网关'
    });
    fireEvent.click(saveButton);
    expect(mockedShowError).toHaveBeenLastCalledWith('id 只允许小写字母、数字与连字符');
    fireEvent.change(screen.getByLabelText('ID'), { target: { value: 'new-prov' } });
    fireEvent.click(saveButton);
    expect(mockedShowError).toHaveBeenLastCalledWith('请选择协议');
    expect(requestsTo('/admin/llm/providers', 'POST')).toHaveLength(0);

    await selectAntdOption('协议', 'OpenAI Chat Completions（openai-chat）');
    fireEvent.click(saveButton);
    await waitFor(() => expect(requestsTo('/admin/llm/providers', 'POST')).toHaveLength(1));
    const post = requestsTo('/admin/llm/providers', 'POST')[0];
    expect(post?.data).toEqual({
      baseUrl: 'https://x',
      id: 'new-prov',
      model: 'glm-4.7',
      name: '新网关',
      protocol: 'openai-chat'
    });
    expect(post?.data).not.toHaveProperty('apiKey');
    await waitFor(() =>
      expect(mockedShowSuccess).toHaveBeenCalledWith(
        'provider「新网关」已新增，激活后成为答疑数据源'
      )
    );
    await waitFor(() => expect(screen.queryByLabelText('ID')).not.toBeInTheDocument());
    expect(await screen.findByText('新网关')).toBeInTheDocument();
    expect(state.providers.some(provider => provider.id === 'new-prov')).toBe(true);
  });

  it('[AC-7] 新增 Provider 填写写-only 密钥：POST 携带 trim 后 apiKey，成功后不回显且仅展示尾号', async () => {
    installLlmMock({ providers: [] });
    renderPage();
    await screen.findByText('环境变量直配（legacy 单 provider）');
    fireEvent.click(screen.getByRole('button', { name: '新增 provider' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/可选：填入=加密入库/u)).toBeInTheDocument();
    await fillProviderForm({
      apiKey: '  sk-new-plaintext-cd34  ',
      baseUrl: 'https://x',
      id: 'new-prov',
      model: 'glm-4.7',
      name: '新条目'
    });
    const keyInput = screen.getByLabelText('API 密钥');
    expect(keyInput).toHaveAttribute('type', 'password');
    await selectAntdOption('协议', 'OpenAI Chat Completions（openai-chat）');
    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() => expect(requestsTo('/admin/llm/providers', 'POST')).toHaveLength(1));
    expect(requestsTo('/admin/llm/providers', 'POST')[0]?.data?.apiKey).toBe(
      'sk-new-plaintext-cd34'
    );
    await waitFor(() => expect(screen.queryByLabelText('API 密钥')).not.toBeInTheDocument());
    expect(await screen.findByText('新条目')).toBeInTheDocument();
    expect(screen.getByLabelText('provider new-prov').textContent).toContain(
      '尾号 ••••cd34'
    );
    expect(screen.queryByText(/sk-new-plaintext-cd34/u)).not.toBeInTheDocument();
    expect(JSON.stringify(localStorage)).not.toContain('sk-new-plaintext-cd34');
    expect(JSON.stringify(sessionStorage)).not.toContain('sk-new-plaintext-cd34');
  });

  it('[AC-7] 新增 Provider 失败：后端文案透出，抽屉与输入保留', async () => {
    installLlmMock({
      promptPostError: undefined,
      providerPostError: 'id 已存在',
      providers: []
    });
    renderPage();
    await screen.findByText('环境变量直配（legacy 单 provider）');
    fireEvent.click(screen.getByRole('button', { name: '新增 provider' }));
    const dialog = await screen.findByRole('dialog');
    await fillProviderForm({
      apiKey: 'sk-keep-me',
      baseUrl: 'https://x',
      id: 'dup-prov',
      model: 'glm-4.7',
      name: '重复条目'
    });
    await selectAntdOption('协议', 'OpenAI Chat Completions（openai-chat）');
    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() => expect(mockedShowError).toHaveBeenLastCalledWith('id 已存在'));
    expect(screen.getByLabelText('ID')).toHaveValue('dup-prov');
    expect(screen.getByLabelText('名称')).toHaveValue('重复条目');
    expect(screen.getByLabelText('API 密钥')).toHaveValue('sk-keep-me');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('[AC-7] 编辑 Provider：回填、id 禁用，PUT 路径整体覆盖元数据且留空密钥不带 apiKey', async () => {
    installLlmMock({
      config: DIRECTORY_CONFIG,
      providers: [STORED_PROVIDER]
    });
    renderPage();
    await screen.findByText('入库密钥条目');
    fireEvent.click(screen.getByRole('button', { name: '编辑 provider stored-prov' }));
    const dialog = await screen.findByRole('dialog');
    const idInput = within(dialog).getByLabelText('ID');
    expect(idInput).toBeDisabled();
    expect(idInput).toHaveValue('stored-prov');
    expect(within(dialog).getByText(/已存密钥尾号 ••••8811/u)).toBeInTheDocument();
    const keyInput = screen.getByLabelText('API 密钥');
    expect(keyInput).toHaveAttribute('type', 'password');
    expect(keyInput).toHaveValue('');

    fireEvent.change(screen.getByLabelText('名称'), { target: { value: '内网网关' } });
    await selectAntdOption('协议', 'OpenAI Responses（openai-responses）');
    fireEvent.change(screen.getByLabelText('端点 Base URL'), {
      target: { value: 'http://10.0.0.8:8080/v1' }
    });
    fireEvent.change(screen.getByLabelText('模型名'), { target: { value: 'glm-4.7-air' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() =>
      expect(requestsTo('/admin/llm/providers/stored-prov', 'PUT')).toHaveLength(1)
    );
    const put = requestsTo('/admin/llm/providers/stored-prov', 'PUT')[0];
    expect(put?.data).toEqual({
      baseUrl: 'http://10.0.0.8:8080/v1',
      model: 'glm-4.7-air',
      name: '内网网关',
      protocol: 'openai-responses'
    });
    expect(put?.data).not.toHaveProperty('apiKey');
    expect(put?.data).not.toHaveProperty('id');
    await waitFor(() =>
      expect(mockedShowSuccess).toHaveBeenCalledWith('provider「内网网关」已更新')
    );
    expect(await screen.findByText('内网网关')).toBeInTheDocument();
  });

  it('[AC-7] 编辑 Provider 填写新密钥：PUT 携带 apiKey，成功后清空输入并仅更新尾号', async () => {
    installLlmMock({
      config: DIRECTORY_CONFIG,
      providers: [STORED_PROVIDER]
    });
    renderPage();
    await screen.findByText('入库密钥条目');
    fireEvent.click(screen.getByRole('button', { name: '编辑 provider stored-prov' }));
    await screen.findByRole('dialog');
    fireEvent.change(screen.getByLabelText('API 密钥'), {
      target: { value: ' sk-rotated-plaintext-99ab ' }
    });
    fireEvent.click(screen.getByRole('button', { name: /^保\s*存$/u }));

    await waitFor(() =>
      expect(requestsTo('/admin/llm/providers/stored-prov', 'PUT')).toHaveLength(1)
    );
    expect(requestsTo('/admin/llm/providers/stored-prov', 'PUT')[0]?.data?.apiKey).toBe(
      'sk-rotated-plaintext-99ab'
    );
    await waitFor(() => expect(screen.queryByLabelText('API 密钥')).not.toBeInTheDocument());
    expect(screen.getByLabelText('provider stored-prov').textContent).toContain(
      '尾号 ••••99ab'
    );
    expect(screen.queryByText(/sk-rotated-plaintext-99ab/u)).not.toBeInTheDocument();
  });

  it('[AC-7] 激活 Provider：PUT /{id}/activate 成功后刷新激活态', async () => {
    installLlmMock({
      config: DIRECTORY_CONFIG,
      providers: [ZCODE_GATEWAY, ZHIPU]
    });
    renderPage();
    await screen.findByText('智谱直连');
    fireEvent.click(screen.getByRole('button', { name: '激活 provider zhipu' }));

    await waitFor(() =>
      expect(requestsTo('/admin/llm/providers/zhipu/activate', 'PUT')).toHaveLength(1)
    );
    await waitFor(() =>
      expect(mockedShowSuccess).toHaveBeenCalledWith(
        '已激活「智谱直连」，答疑数据源即时切换'
      )
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '激活 provider zcode-gateway' })
      ).toBeEnabled()
    );
    expect(screen.getByLabelText('provider zhipu').textContent).toContain('激活中');
  });

  it('[AC-7] 激活 Provider 失败：提示后端文案且激活态不变', async () => {
    installLlmMock({
      config: DIRECTORY_CONFIG,
      providerActivateError: '激活失败：网关不可达',
      providers: [ZCODE_GATEWAY, ZHIPU]
    });
    renderPage();
    await screen.findByText('智谱直连');
    fireEvent.click(screen.getByRole('button', { name: '激活 provider zhipu' }));

    await waitFor(() =>
      expect(mockedShowError).toHaveBeenLastCalledWith('激活失败：网关不可达')
    );
    expect(screen.getByLabelText('provider zcode-gateway').textContent).toContain('激活中');
    expect(screen.getByRole('button', { name: '激活 provider zhipu' })).toBeEnabled();
  });

  it('[AC-7] 删除 Provider：取消不发请求，确认后 DELETE 并刷新目录', async () => {
    const state = installLlmMock({
      config: DIRECTORY_CONFIG,
      providers: [ZCODE_GATEWAY, ZHIPU]
    });
    renderPage();
    await screen.findByText('智谱直连');
    fireEvent.click(screen.getByRole('button', { name: '删除 provider zhipu' }));
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/其入库密钥一并删除/u);
    expect(dialog).toHaveTextContent(/激活中的 provider 不能删除/u);
    expect(requestsTo('/admin/llm/providers/zhipu', 'DELETE')).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: /^取\s*消$/u }));
    expect(requestsTo('/admin/llm/providers/zhipu', 'DELETE')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: '删除 provider zhipu' }));
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^删\s*除$/u }));
    await waitFor(() =>
      expect(requestsTo('/admin/llm/providers/zhipu', 'DELETE')).toHaveLength(1)
    );
    await waitFor(() =>
      expect(mockedShowSuccess).toHaveBeenCalledWith(
        'provider 已从目录移除，其入库密钥一并删除（环境变量密钥未改动）'
      )
    );
    await waitFor(() => expect(screen.queryByText('智谱直连')).not.toBeInTheDocument());
    expect(state.providers.some(provider => provider.id === 'zhipu')).toBe(false);
  });

  it('[AC-7] 删除激活中 Provider 被拒绝：文案透出，弹窗与条目保留', async () => {
    installLlmMock({
      config: DIRECTORY_CONFIG,
      providerDeleteError: '激活中的 provider 不能删除，请先激活其他 provider',
      providers: [ZCODE_GATEWAY, ZHIPU]
    });
    renderPage();
    await screen.findByText('ZCode 网关');
    fireEvent.click(screen.getByRole('button', { name: '删除 provider zcode-gateway' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^删\s*除$/u }));
    await waitFor(() =>
      expect(mockedShowError).toHaveBeenLastCalledWith(
        '激活中的 provider 不能删除，请先激活其他 provider'
      )
    );
    expect(screen.getByText('ZCode 网关')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent(/其入库密钥一并删除/u);
  });
});

describe('ModelsPage 用量与预算定价', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    mockedShowError.mockReset();
    mockedShowSuccess.mockReset();
  });

  it('[AC-7] 用量卡渲染指标、WARN 徽标与分场景小计（含未知场景原样键名）', async () => {
    installLlmMock({ usage: USAGE_WARN, providers: [] });
    renderPage();
    expect(await screen.findByText('82.5')).toBeInTheDocument();
    expect(screen.getByText('本月已用（元）')).toBeInTheDocument();
    expect(screen.getByText('预算（元）')).toBeInTheDocument();
    expect(screen.getByText('83%')).toBeInTheDocument();
    expect(screen.getByText('口径月份（UTC）')).toBeInTheDocument();
    expect(screen.getByText('2026-11')).toBeInTheDocument();
    expect(screen.getByText('≥80% 提醒')).toBeInTheDocument();
    expect(screen.getAllByText('题目答疑').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('模型复核').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('申诉初裁').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('custom-scene')).toBeInTheDocument();
    expect(screen.getByText(/34 次 · 15420 tokens · 成本 8\.2 元/u)).toBeInTheDocument();
    expect(screen.getByText(/12 次 · 9000 tokens · 成本 4\.3 元/u)).toBeInTheDocument();
  });

  it('[AC-7] 用量状态徽标四态：UNSET/OK/WARN/EXCEEDED 与降级说明', async () => {
    installLlmMock({ usage: USAGE_UNSET, providers: [] });
    let view = renderPage();
    expect(await screen.findByText('未设预算')).toBeInTheDocument();
    expect(screen.getByText('预算（元）').parentElement?.textContent).toContain('—');
    expect(screen.getByText('已用百分比').parentElement?.textContent).toContain('—');
    view.unmount();

    installLlmMock({
      usage: { ...USAGE_WARN, budgetCny: 50, percent: 50, spentCny: 25, status: 'OK' },
      providers: []
    });
    view = renderPage();
    expect(await screen.findByText('正常')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    view.unmount();

    installLlmMock({
      usage: {
        ...USAGE_WARN,
        budgetCny: 100,
        percent: 120,
        spentCny: 120,
        status: 'EXCEEDED'
      },
      providers: []
    });
    renderPage();
    expect(await screen.findByText('≥100% 强制门已生效')).toBeInTheDocument();
    expect(
      screen.getByText(/答疑拒新调用（40306），复核\/申诉初裁走降级路径/u)
    ).toBeInTheDocument();
  });

  it('[AC-7] 用量区块失败：区块内提示可重试，不拖垮配置卡与 Prompt 列表', async () => {
    const state = installLlmMock({
      failUsageGets: 1,
      providers: [],
      usage: USAGE_WARN,
      usageErrorMessage: '用量服务异常'
    });
    renderPage();
    expect(
      await screen.findByText('用量视图加载失败，其余配置不受影响。')
    ).toBeInTheDocument();
    expect(screen.getByText('用量服务异常')).toBeInTheDocument();
    expect(screen.getByLabelText('当前模型')).toHaveValue('glm-4.7');
    expect(await screen.findByText('题目答疑（ask）')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^重\s*试$/u }));
    expect(await screen.findByText('82.5')).toBeInTheDocument();
    expect(state.counts.usageGets).toBe(2);
  });

  it('[AC-7] 预算与定价本地校验：非正数/空模型名/非正单价均拦截，全空行跳过', async () => {
    installLlmMock({
      config: { ...LEGACY_CONFIG, monthlyBudgetCny: 80 },
      providers: []
    });
    renderPage();
    const budgetInput = await screen.findByLabelText('月度预算（元）');
    expect(budgetInput).toHaveValue('80');
    const saveButton = screen.getByRole('button', { name: '保存预算与定价' });

    fireEvent.change(budgetInput, { target: { value: '0' } });
    fireEvent.click(saveButton);
    expect(mockedShowError).toHaveBeenLastCalledWith('月度预算需为正数（清空=不设预算）');
    expect(configPutBodies()).toHaveLength(0);

    fireEvent.change(budgetInput, { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: '增加定价行' }));
    fireEvent.change(screen.getByLabelText('定价行 1 模型名'), {
      target: { value: 'glm-4.7' }
    });
    fireEvent.change(screen.getByLabelText('定价行 1 输出单价'), {
      target: { value: '8' }
    });
    fireEvent.click(saveButton);
    expect(mockedShowError).toHaveBeenLastCalledWith('定价单价必须为正数');
    expect(configPutBodies()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('定价行 1 模型名'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('定价行 1 输入单价'), { target: { value: '2' } });
    fireEvent.click(saveButton);
    expect(mockedShowError).toHaveBeenLastCalledWith('定价行模型名不能为空');
    expect(configPutBodies()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('定价行 1 模型名'), {
      target: { value: 'glm-4.7' }
    });
    fireEvent.change(screen.getByLabelText('定价行 1 输入单价'), { target: { value: '-2' } });
    fireEvent.click(saveButton);
    expect(mockedShowError).toHaveBeenLastCalledWith('定价单价必须为正数');
    expect(configPutBodies()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('定价行 1 输入单价'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '增加定价行' }));
    fireEvent.click(saveButton);
    await waitFor(() => expect(configPutBodies()).toHaveLength(1));
    expect(configPutBodies()[0]?.pricing).toEqual({
      'glm-4.7': { inputPerMillionCny: 2, outputPerMillionCny: 8 }
    });
  });

  it('[AC-7] 保存预算：legacy 态携带端点/模型与预算/定价，成功后回显并失效用量', async () => {
    const state = installLlmMock({ providers: [], usage: USAGE_WARN });
    renderPage();
    const budgetInput = await screen.findByLabelText('月度预算（元）');
    expect(budgetInput).toHaveValue('');
    expect(screen.getByText(/未设定价：所有调用不计入预算/u)).toBeInTheDocument();
    fireEvent.change(budgetInput, { target: { value: '99.9' } });
    fireEvent.click(screen.getByRole('button', { name: '增加定价行' }));
    fireEvent.change(screen.getByLabelText('定价行 1 模型名'), {
      target: { value: 'glm-4.7' }
    });
    fireEvent.change(screen.getByLabelText('定价行 1 输入单价'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('定价行 1 输出单价'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: '保存预算与定价' }));

    await waitFor(() => expect(configPutBodies()).toHaveLength(1));
    expect(configPutBodies()[0]).toEqual({
      baseUrl: LEGACY_CONFIG.baseUrl,
      enabled: true,
      model: LEGACY_CONFIG.model,
      monthlyBudgetCny: 99.9,
      pricing: { 'glm-4.7': { inputPerMillionCny: 2, outputPerMillionCny: 8 } }
    });
    expect(configPutBodies()[0]).not.toHaveProperty('apiKey');
    await waitFor(() =>
      expect(mockedShowSuccess).toHaveBeenCalledWith('预算与定价已保存，护栏即时生效')
    );
    await waitFor(() => expect(screen.getByLabelText('月度预算（元）')).toHaveValue('99.9'));
    expect(screen.getByLabelText('定价行 1 模型名')).toHaveValue('glm-4.7');
    await waitFor(() => expect(state.counts.usageGets).toBeGreaterThanOrEqual(2));
    expect(state.counts.configGets).toBeGreaterThanOrEqual(2);
  });

  it('[AC-7] 保存预算：目录激活态不携带 baseUrl/model', async () => {
    installLlmMock({
      config: DIRECTORY_CONFIG,
      providers: [ZCODE_GATEWAY],
      usage: USAGE_WARN
    });
    renderPage();
    const budgetInput = await screen.findByLabelText('月度预算（元）');
    fireEvent.change(budgetInput, { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: '保存预算与定价' }));

    await waitFor(() => expect(configPutBodies()).toHaveLength(1));
    expect(configPutBodies()[0]).toEqual({
      enabled: true,
      monthlyBudgetCny: 50,
      pricing: {}
    });
    expect(configPutBodies()[0]).not.toHaveProperty('baseUrl');
    expect(configPutBodies()[0]).not.toHaveProperty('model');
  });

  it('[AC-7] 清空预算与删除定价行：缺省即清除，删除行不影响剩余行值', async () => {
    installLlmMock({
      config: {
        ...LEGACY_CONFIG,
        monthlyBudgetCny: 80,
        pricing: {
          'glm-4.7': { inputPerMillionCny: 2, outputPerMillionCny: 8 },
          'glm-5.3': { inputPerMillionCny: 1, outputPerMillionCny: 4 }
        }
      },
      providers: []
    });
    renderPage();
    const budgetInput = await screen.findByLabelText('月度预算（元）');
    expect(budgetInput).toHaveValue('80');
    expect(screen.getByLabelText('定价行 1 模型名')).toHaveValue('glm-4.7');
    expect(screen.getByLabelText('定价行 2 模型名')).toHaveValue('glm-5.3');

    fireEvent.click(screen.getByRole('button', { name: '删除定价行 1' }));
    expect(screen.getByLabelText('定价行 1 模型名')).toHaveValue('glm-5.3');
    expect(screen.getByLabelText('定价行 1 输入单价')).toHaveValue('1');
    fireEvent.click(screen.getByRole('button', { name: '删除定价行 1' }));
    expect(screen.getByText(/未设定价：所有调用不计入预算/u)).toBeInTheDocument();

    fireEvent.change(budgetInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '保存预算与定价' }));
    await waitFor(() => expect(configPutBodies()).toHaveLength(1));
    expect(configPutBodies()[0]).not.toHaveProperty('monthlyBudgetCny');
    expect(configPutBodies()[0]?.pricing).toEqual({});
    expect(configPutBodies()[0]).toEqual({
      baseUrl: LEGACY_CONFIG.baseUrl,
      enabled: true,
      model: LEGACY_CONFIG.model,
      pricing: {}
    });
  });

  it('[AC-7] 预算保存失败：后端 40000 文案透出且表单输入保留', async () => {
    const state = installLlmMock({
      configPutError: 'monthlyBudgetCny 超出上限（最大 1000000000 元）',
      providers: [],
      usage: USAGE_WARN
    });
    renderPage();
    const budgetInput = await screen.findByLabelText('月度预算（元）');
    fireEvent.change(budgetInput, { target: { value: '1000000001' } });
    fireEvent.click(screen.getByRole('button', { name: '保存预算与定价' }));

    await waitFor(() =>
      expect(mockedShowError).toHaveBeenLastCalledWith(
        'monthlyBudgetCny 超出上限（最大 1000000000 元）'
      )
    );
    expect(screen.getByLabelText('月度预算（元）')).toHaveValue('1000000001');
    expect(state.counts.configGets).toBe(1);
  });
});

describe('ModelsPage Prompt 版本治理与静态占位', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    mockedShowError.mockReset();
    mockedShowSuccess.mockReset();
  });

  it('[AC-7] Prompt 列表：名称/版本/标签/首行摘要/时间，候选行有激活按钮，空态展示', async () => {
    const state = installLlmMock({
      prompts: CANDIDATE_PROMPTS,
      providers: []
    });
    const view = renderPage();
    expect(await screen.findByText('题目答疑（ask）')).toBeInTheDocument();
    expect(screen.getAllByText('模型复核（review）')).toHaveLength(2);
    expect(screen.getByText('申诉初裁（appeal）')).toBeInTheDocument();
    expect(screen.getAllByText('v1 · 登记于 2026-11-06')).toHaveLength(3);
    expect(screen.getByText('v2 · 登记于 2026-11-18')).toBeInTheDocument();
    expect(screen.getByText('候选')).toBeInTheDocument();
    expect(screen.getAllByText('启用中').length).toBeGreaterThanOrEqual(3);
    expect(
      screen.getByText('你是「译练」的题目答疑助手，面向中文母语者的中译英刻意练习。请遵守：')
    ).toBeInTheDocument();
    expect(screen.getByText('复核提示词 v2 候选正文')).toBeInTheDocument();
    expect(screen.getByTitle(/复核提示词 v2 候选正文/u)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '激活 Prompt review v2' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /激活 Prompt ask v1/u })).toBeNull();
    expect(requestsTo('/admin/prompts', 'GET')[0]?.params).toMatchObject({
      page: 1,
      size: 100
    });
    expect(state.counts.promptGets).toBeGreaterThanOrEqual(1);
    view.unmount();

    installLlmMock({ prompts: [], providers: [] });
    renderPage();
    expect(await screen.findByText('暂无 Prompt 版本')).toBeInTheDocument();
  });

  it('[AC-7] 激活 Prompt：确认弹窗后 POST activate，成功后刷新标签流转', async () => {
    installLlmMock({
      prompts: CANDIDATE_PROMPTS,
      providers: []
    });
    renderPage();
    const activateButton = await screen.findByRole('button', {
      name: '激活 Prompt review v2'
    });
    fireEvent.click(activateButton);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/切换到 v2/u);
    expect(dialog).toHaveTextContent(/降为候选/u);
    fireEvent.click(within(dialog).getByRole('button', { name: /^激\s*活$/u }));

    await waitFor(() =>
      expect(requestsTo('/admin/prompts/4/activate', 'POST')).toHaveLength(1)
    );
    await waitFor(() =>
      expect(mockedShowSuccess).toHaveBeenCalledWith(
        '「模型复核」已切换到 v2，即时生效'
      )
    );
    expect(
      await screen.findByRole('button', { name: '激活 Prompt review v1' })
    ).toBeEnabled();
    expect(screen.queryByRole('button', { name: '激活 Prompt review v2' })).toBeNull();
    expect(screen.getByText('复核提示词 v2 候选正文')).toBeInTheDocument();
  });

  it('[AC-7] 登记 Prompt：空内容拦截、场景切换保留内容、POST 成功后 CANDIDATE 入列', async () => {
    installLlmMock({ providers: [] });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '登记 Prompt 新版本' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('模型复核（review）')).toBeInTheDocument();
    expect(screen.getByText('0 / 20000 字符')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '登记为候选版本' }));
    expect(mockedShowError).toHaveBeenLastCalledWith('Prompt 内容不能为空');
    expect(requestsTo('/admin/prompts', 'POST')).toHaveLength(0);

    const textarea = screen.getByLabelText('Prompt 系统提示全文');
    fireEvent.change(textarea, { target: { value: '复核提示词 v2 候选正文' } });
    fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: 'Prompt 场景' }));
    fireEvent.click(
      await screen.findByText('题目答疑（ask）', {
        selector: '.ant-select-item-option-content'
      })
    );
    expect(screen.getByLabelText('Prompt 系统提示全文')).toHaveValue('复核提示词 v2 候选正文');
    fireEvent.click(within(dialog).getByRole('button', { name: '登记为候选版本' }));

    await waitFor(() => expect(requestsTo('/admin/prompts', 'POST')).toHaveLength(1));
    expect(requestsTo('/admin/prompts', 'POST')[0]?.data).toEqual({
      content: '复核提示词 v2 候选正文',
      name: 'ask'
    });
    await waitFor(() =>
      expect(mockedShowSuccess).toHaveBeenCalledWith(
        '「题目答疑」v2 已登记为候选版本，激活后生效'
      )
    );
    await waitFor(() =>
      expect(screen.queryByLabelText('Prompt 系统提示全文')).not.toBeInTheDocument()
    );
    expect(await screen.findByRole('button', { name: '激活 Prompt ask v2' })).toBeEnabled();
    expect(screen.getByText('复核提示词 v2 候选正文')).toBeInTheDocument();
  });

  it('[AC-7] 登记 Prompt 长度按码点校验：20001 码点拦截，20000 码点可提交', async () => {
    installLlmMock({ providers: [] });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '登记 Prompt 新版本' }));
    const dialog = await screen.findByRole('dialog');
    const tooLong = '😀'.repeat(20001);
    fireEvent.change(screen.getByLabelText('Prompt 系统提示全文'), {
      target: { value: tooLong }
    });
    expect(screen.getByText('20001 / 20000 字符')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '登记为候选版本' }));
    expect(mockedShowError).toHaveBeenLastCalledWith(
      'Prompt 内容超出长度限制（≤20000 字符）'
    );
    expect(requestsTo('/admin/prompts', 'POST')).toHaveLength(0);

    const exact = '😀'.repeat(20000);
    fireEvent.change(screen.getByLabelText('Prompt 系统提示全文'), {
      target: { value: exact }
    });
    expect(screen.getByText('20000 / 20000 字符')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '登记为候选版本' }));
    await waitFor(() => expect(requestsTo('/admin/prompts', 'POST')).toHaveLength(1));
    expect(requestsTo('/admin/prompts', 'POST')[0]?.data).toEqual({
      content: exact,
      name: 'review'
    });
  });

  it('[AC-7] 登记 Prompt 失败：后端 40000 文案透出，抽屉与输入保留', async () => {
    installLlmMock({
      promptPostError: 'name 只能为 ask、review 或 appeal',
      providers: []
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '登记 Prompt 新版本' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(screen.getByLabelText('Prompt 系统提示全文'), {
      target: { value: '任意正文' }
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '登记为候选版本' }));

    await waitFor(() =>
      expect(mockedShowError).toHaveBeenLastCalledWith(
        'name 只能为 ask、review 或 appeal'
      )
    );
    expect(screen.getByLabelText('Prompt 系统提示全文')).toHaveValue('任意正文');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByTitle('任意正文')).not.toBeInTheDocument();
  });

  it('[AC-7] Prompt 区块失败：区块内提示可重试，不拖垮配置卡与用量', async () => {
    const state = installLlmMock({
      failPromptGets: 1,
      promptErrorMessage: 'Prompt 服务异常',
      providers: [],
      usage: USAGE_WARN
    });
    renderPage();
    expect(
      await screen.findByText('Prompt 版本加载失败，其余配置不受影响。')
    ).toBeInTheDocument();
    expect(screen.getByText('Prompt 服务异常')).toBeInTheDocument();
    expect(screen.getByLabelText('当前模型')).toHaveValue('glm-4.7');
    expect(await screen.findByText('82.5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^重\s*试$/u }));
    expect(await screen.findByText('题目答疑（ask）')).toBeInTheDocument();
    expect(state.counts.promptGets).toBe(2);
  });

  it('[AC-7] 静态占位区：AI 功能清单与任务路由保留并标注占位展示，不发起额外接口', async () => {
    installLlmMock({ providers: [] });
    renderPage();
    expect(await screen.findByText('AI 功能清单')).toBeInTheDocument();
    expect(screen.getByText(/功能规划占位展示，不发起接口请求/u)).toBeInTheDocument();
    expect(screen.getByText('整句翻译批改（AI 增强）')).toBeInTheDocument();
    expect(screen.getByText('只判断语义等价，不评价风格')).toBeInTheDocument();
    expect(screen.getAllByText('生成更地道的表达').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('规划中').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('任务路由')).toBeInTheDocument();
    expect(screen.getByText('语块填空批改')).toBeInTheDocument();
    expect(screen.getByText('本地确定性判定，零成本零延迟')).toBeInTheDocument();
    expect(screen.getAllByText('local-rules').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('deepseek:deepseek-chat').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('deepseek:deepseek-reasoner')).toBeInTheDocument();
    expect(screen.getByText(/原型占位展示，不发起接口请求/u)).toBeInTheDocument();
    const urls = new Set(requestConfigs().map(cfg => cfg.url));
    expect(urls).toEqual(
      new Set([
        '/admin/llm/config',
        '/admin/llm/providers',
        '/admin/llm/usage',
        '/admin/prompts'
      ])
    );
  });
});
