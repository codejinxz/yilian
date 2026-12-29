import type {
  LlmConfig,
  LlmConfigUpdateInput,
  LlmPricing,
  LlmProviderCreateInput,
  LlmProviderUpdateInput
} from '@/service/api/llm';

import {
  type BudgetFormState,
  type LegacyFormState,
  PROMPT_CONTENT_MAX_CHARS,
  PROMPT_SCENE_OPTIONS,
  type PromptFormState,
  type ProviderFormModel
} from './model-constants';

/** provider 表单提交结果：校验失败返回文案，否则按模式返回创建或更新入参。 */
export type ProviderPayloadResult =
  | { error: string }
  | { input: LlmProviderCreateInput; mode: 'create' }
  | { id: string; mode: 'edit'; values: LlmProviderUpdateInput };

/**
 * 校验 provider 表单并构造提交入参；apiKey 仅非空白时携带。
 * @param form 表单模式与字段状态
 * @returns 校验错误或创建/更新入参
 */
export function buildProviderPayload(form: ProviderFormModel): ProviderPayloadResult {
  const state = form.state;
  if (
    !state.id.trim() ||
    !state.name.trim() ||
    !state.baseUrl.trim() ||
    !state.model.trim()
  ) {
    return { error: 'id、名称、端点与模型名均为必填' };
  }
  if (!/^[a-z0-9-]+$/u.test(state.id.trim())) {
    return { error: 'id 只允许小写字母、数字与连字符' };
  }
  if (!state.protocol) {
    return { error: '请选择协议' };
  }
  const apiKey = state.apiKey.trim() || undefined;
  const common = {
    apiKey,
    baseUrl: state.baseUrl.trim(),
    model: state.model.trim(),
    name: state.name.trim(),
    protocol: state.protocol
  };
  if (form.mode === 'create') {
    return { input: { ...common, id: state.id.trim() }, mode: 'create' };
  }
  return { id: state.id.trim(), mode: 'edit', values: common };
}

/** 预算表单提交结果：校验失败返回文案，否则返回完整配置更新入参。 */
export type BudgetPayloadResult = { error: string } | { input: LlmConfigUpdateInput };

/** 预算表单提交所需的上下文。 */
export interface BudgetPayloadContext {
  /** 当前配置视图。 */
  config: LlmConfig;
  /** 是否存在激活的目录条目。 */
  directoryActive: boolean;
  /** 预算表单状态。 */
  form: BudgetFormState;
  /** legacy 表单当前值。 */
  legacyForm: LegacyFormState | null;
}

/**
 * 校验预算与定价表单并构造更新入参；空预算=清除，空定价行跳过。
 * @param context 预算表单、配置视图与目录激活态
 * @returns 校验错误或配置更新入参
 */
export function buildBudgetPayload({
  config,
  directoryActive,
  form,
  legacyForm
}: BudgetPayloadContext): BudgetPayloadResult {
  const trimmedBudget = form.budget.trim();
  let monthlyBudgetCny: number | undefined;
  if (trimmedBudget !== '') {
    const parsed = Number(trimmedBudget);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { error: '月度预算需为正数（清空=不设预算）' };
    }
    monthlyBudgetCny = parsed;
  }
  const pricing: LlmPricing = {};
  for (const row of form.rows) {
    const isEmptyRow =
      row.model.trim() === '' && row.input.trim() === '' && row.output.trim() === '';
    if (!isEmptyRow) {
      const input = Number(row.input);
      const output = Number(row.output);
      if (row.model.trim() === '') {
        return { error: '定价行模型名不能为空' };
      }
      if (!Number.isFinite(input) || input <= 0 || !Number.isFinite(output) || output <= 0) {
        return { error: '定价单价必须为正数' };
      }
      pricing[row.model.trim()] = {
        inputPerMillionCny: input,
        outputPerMillionCny: output
      };
    }
  }
  return {
    input: {
      ...(directoryActive
        ? {}
        : {
            baseUrl: legacyForm?.baseUrl.trim() ?? '',
            model: legacyForm?.model.trim() ?? ''
          }),
      enabled: config.enabled,
      monthlyBudgetCny,
      pricing
    }
  };
}

/**
 * 校验 Prompt 登记表单：场景白名单、内容非空且码点数不超过上限。
 * @param form 登记表单状态
 * @returns 校验错误文案；通过时为 null
 */
export function validatePromptForm(form: PromptFormState): string | null {
  if (!PROMPT_SCENE_OPTIONS.some(scene => scene === form.name)) {
    return '请选择场景';
  }
  if (form.content.trim() === '') {
    return 'Prompt 内容不能为空';
  }
  if ([...form.content].length > PROMPT_CONTENT_MAX_CHARS) {
    return 'Prompt 内容超出长度限制（≤20000 字符）';
  }
  return null;
}
