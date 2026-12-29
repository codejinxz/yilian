import type {
  LlmConfig,
  LlmConfigUpdateInput,
  LlmProtocol,
  LlmProvider,
  LlmUsage,
  PromptName
} from '@/service/api/llm';

/** 模型页查询键：配置、目录、用量与 Prompt 版本列表相互独立。 */
export const modelsQueryKeys = {
  config: ['admin', 'llm', 'config'] as const,
  promptList: ['admin', 'prompts', { page: 1, size: 100 }] as const,
  prompts: ['admin', 'prompts'] as const,
  providers: ['admin', 'llm', 'providers'] as const,
  usage: ['admin', 'llm', 'usage'] as const
};

/** 页面顶部的现状说明：只描述当前解析方式，不承诺密钥通道唯一。 */
export const PAGE_NOTE =
  '本页管理 provider 目录、激活切换与答疑开关；条目密钥可在抽屉录入（加密入库，不回显）或按条目 ID 走环境变量；目录为空时可在「答疑 LLM」卡直接编辑端点/模型/密钥（保存即时生效），开关与配置改动写入操作日志。';

/** 任务路由原型占位值，仅作展示参考，不发起接口请求。 */
export const M3_ROUTES = [
  { task: '语块填空批改', model: 'local-rules', note: '本地确定性判定，零成本零延迟' },
  { task: '整句翻译批改', model: 'deepseek:deepseek-chat', note: '五维评分 + 逐句证据' },
  { task: '申诉裁决', model: 'deepseek:deepseek-reasoner', note: '只判断语义等价' },
  { task: '改写建议', model: 'deepseek:deepseek-chat', note: '生成更地道的表达' }
] as const;

/** Prompt 场景名的展示文案；未知场景原样展示键名。 */
export const PROMPT_NAME_LABELS: Record<string, string> = {
  ask: '题目答疑',
  review: '模型复核',
  appeal: '申诉初裁'
};

/** 登记新版本对话框的可选场景（与服务端 name 白名单同源）。 */
export const PROMPT_SCENE_OPTIONS: readonly PromptName[] = ['ask', 'review', 'appeal'];

/** 登记内容的长度上限（与服务端校验同口径，按 Unicode 码点计数）。 */
export const PROMPT_CONTENT_MAX_CHARS = 20000;

/** AI 功能清单的将来功能插槽：只做占位展示。 */
export const M3_FEATURES = [
  { id: 'free-grading', name: '整句翻译批改（AI 增强）', meta: '五维评分 + 逐句证据' },
  { id: 'appeal', name: '申诉裁决', meta: '只判断语义等价，不评价风格' },
  { id: 'rewrite', name: '改写建议', meta: '生成更地道的表达' }
] as const;

/** 协议下拉与徽标的展示文案（wire 值保持原样，附中文名便于识别）。 */
export const PROTOCOL_LABELS: Record<LlmProtocol, string> = {
  'anthropic-messages': 'Anthropic Messages',
  'openai-chat': 'OpenAI Chat Completions',
  'openai-responses': 'OpenAI Responses'
};

/** 协议下拉选项：值保持 wire 协议名。 */
export const PROTOCOL_OPTIONS: Array<{ label: string; value: LlmProtocol }> = (
  Object.keys(PROTOCOL_LABELS) as LlmProtocol[]
).map(protocol => ({
  label: `${PROTOCOL_LABELS[protocol]}（${protocol}）`,
  value: protocol
}));

/** 用量视图已知场景的展示文案；未知场景原样展示键名。 */
export const SCENE_LABELS: Record<string, string> = {
  'tutor-ask': '题目答疑',
  review: '模型复核',
  appeal: '申诉初裁'
};

/** legacy 卡编辑表单状态：apiKey 只写，永远空白起步。 */
export interface LegacyFormState {
  apiKey: string;
  baseUrl: string;
  enabled: boolean;
  model: string;
}

/** 单个定价行的表单状态：id 为行内稳定键，避免增删打乱受控输入。 */
export interface PricingRowState {
  id: string;
  input: string;
  model: string;
  output: string;
}

/** 预算与定价编辑表单状态：预算空串=未设（提交时清除）。 */
export interface BudgetFormState {
  budget: string;
  rows: PricingRowState[];
}

/** 新增/编辑 provider 的字段状态；protocol 空串表达未选择。 */
export interface ProviderFormState {
  apiKey: string;
  baseUrl: string;
  existingLast4: string | null;
  id: string;
  model: string;
  name: string;
  protocol: LlmProtocol | '';
}

/** provider 表单模式与字段值的组合；为 null 时抽屉关闭。 */
export interface ProviderFormModel {
  mode: 'create' | 'edit';
  state: ProviderFormState;
}

/** Prompt 登记表单状态。 */
export interface PromptFormState {
  content: string;
  name: PromptName;
}

/**
 * 答疑关联态文案：开关与凭证齐备性缺一功能都不可用。
 * @param enabled 管理端开关
 * @param credentialsComplete 凭证按协议口径是否齐备
 * @returns 展示文案
 */
export function askLinkageLabel(enabled: boolean, credentialsComplete: boolean): string {
  if (enabled && credentialsComplete) {
    return '启用中';
  }
  return enabled ? '未生效（缺凭证）' : '未开放';
}

/**
 * 预算护栏状态徽标的文案与 AntD 语义色。
 * @param status 服务端状态串
 * @returns 徽标文案与 Tag 颜色
 */
export function budgetStatusBadge(status: LlmUsage['status']): {
  color: 'default' | 'error' | 'success' | 'warning';
  label: string;
} {
  if (status === 'EXCEEDED') {
    return { color: 'error', label: '≥100% 强制门已生效' };
  }
  if (status === 'WARN') {
    return { color: 'warning', label: '≥80% 提醒' };
  }
  if (status === 'OK') {
    return { color: 'success', label: '正常' };
  }
  return { color: 'default', label: '未设预算' };
}

/**
 * 预算与定价的透传载荷：携带服务端当前值，避免状态型 PUT 缺少字段时被清除。
 * @param config 服务端当前配置视图
 * @returns 可直接展开进更新入参的预算与定价字段
 */
export function budgetPassthrough(
  config: LlmConfig
): Pick<LlmConfigUpdateInput, 'monthlyBudgetCny' | 'pricing'> {
  return {
    monthlyBudgetCny: config.monthlyBudgetCny === null ? undefined : config.monthlyBudgetCny,
    pricing: config.pricing ?? undefined
  };
}

/**
 * 由配置视图构造预算表单初始值；预算为空串表示未设。
 * @param config 服务端当前配置视图
 * @returns 预算与定价表单状态
 */
export function budgetFormFromConfig(config: LlmConfig): BudgetFormState {
  return {
    budget: config.monthlyBudgetCny === null ? '' : String(config.monthlyBudgetCny),
    rows: config.pricing
      ? Object.entries(config.pricing).map(([model, pricing]) => ({
          id: `row-${model}`,
          input: String(pricing.inputPerMillionCny),
          model,
          output: String(pricing.outputPerMillionCny)
        }))
      : []
  };
}

/**
 * 判断两份预算表单是否等值，用于避免无变化时替换受控对象。
 * @param left 当前表单状态
 * @param right 新构造的表单状态
 * @returns 预算与所有定价行完全一致时为 true
 */
export function sameBudgetForm(left: BudgetFormState, right: BudgetFormState): boolean {
  if (left.budget !== right.budget || left.rows.length !== right.rows.length) {
    return false;
  }
  return left.rows.every((row, index) => {
    const other = right.rows[index];
    return (
      other !== undefined &&
      row.id === other.id &&
      row.model === other.model &&
      row.input === other.input &&
      row.output === other.output
    );
  });
}

/**
 * 构造 provider 抽屉表单初始值；新增全空且不预选协议，编辑回填条目。
 * @param provider 编辑目标；缺省表示新增
 * @returns 表单字段状态
 */
export function providerFormStateFor(provider?: LlmProvider): ProviderFormState {
  return {
    apiKey: '',
    baseUrl: provider?.baseUrl ?? '',
    existingLast4: provider?.keyLast4 ?? null,
    id: provider?.id ?? '',
    model: provider?.model ?? '',
    name: provider?.name ?? '',
    protocol: provider?.protocol ?? ''
  };
}
