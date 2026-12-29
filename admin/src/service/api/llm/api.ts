import { emptyToUndefined } from '@/service/api/common';
import { request } from '@/service/request';

import {
  type LlmConfig,
  type LlmConfigUpdateInput,
  type LlmProvider,
  type LlmProviderCreateInput,
  type LlmProviderUpdateInput,
  type LlmUsage,
  type PromptRegisterInput,
  type PromptVersion,
  type PromptVersionPage,
  type PromptVersionQuery,
  llmConfigSchema,
  llmProviderListSchema,
  llmProviderSchema,
  llmUsageSchema,
  promptVersionPageSchema,
  promptVersionSchema
} from './schema';
import { LLM_URLS, llmProviderActivateUrl, llmProviderUrl, promptActivateUrl } from './urls';

/**
 * 读取答疑 LLM 配置；返回生效值、密钥状态与预算护栏字段，API Key 明文不回读。
 * @param signal 供查询在离开页面或切换条件时中止旧请求
 * @returns 配置视图：生效端点与模型、凭证齐备性、来源、密钥尾号及预算定价
 */
export function getLlmConfig(signal?: AbortSignal): Promise<LlmConfig> {
  return request<LlmConfig>({ signal, url: LLM_URLS.CONFIG }).then(data => llmConfigSchema.parse(data));
}

/**
 * 更新答疑 LLM 配置；baseUrl/model 与预算定价是状态型字段，字段出现即表达完整意图。
 * @param input 开关与可选的覆盖、密钥、预算和定价字段
 * @returns 更新后的配置视图
 */
export function updateLlmConfig(input: LlmConfigUpdateInput): Promise<LlmConfig> {
  const apiKey = input.apiKey?.trim();
  const body: Record<string, unknown> = { enabled: input.enabled };
  // 状态型字段：字段出现即表达完整意图，空串表示清除覆盖并回退环境变量
  if (input.baseUrl !== undefined) {
    body.baseUrl = input.baseUrl;
  }
  if (input.model !== undefined) {
    body.model = input.model;
  }
  // 写-only 密钥：非空白才发送，空或未提供表示不变更
  if (apiKey) {
    body.apiKey = apiKey;
  }
  if (input.clearKey) {
    body.clearKey = true;
  }
  // 预算与定价同为状态型字段：出现即落值或整体替换，缺省表示清除
  if (input.monthlyBudgetCny !== undefined) {
    body.monthlyBudgetCny = input.monthlyBudgetCny;
  }
  if (input.pricing !== undefined) {
    body.pricing = input.pricing;
  }
  return request<LlmConfig>({
    data: body,
    method: 'PUT',
    url: LLM_URLS.CONFIG
  }).then(data => llmConfigSchema.parse(data));
}

/**
 * 读取本月 LLM 用量视图。
 * @param signal 供查询在离开页面或切换条件时中止旧请求
 * @returns UTC 自然月的已用金额、预算、百分比、状态与分场景小计
 */
export function getLlmUsage(signal?: AbortSignal): Promise<LlmUsage> {
  return request<LlmUsage>({ signal, url: LLM_URLS.USAGE }).then(data => llmUsageSchema.parse(data));
}

/**
 * 列出 provider 目录并解包 items 数组。
 * @param signal 供查询在离开页面或切换条件时中止旧请求
 * @returns 目录条目数组，保持服务端顺序
 */
export function getLlmProviders(signal?: AbortSignal): Promise<LlmProvider[]> {
  return request<unknown>({ signal, url: LLM_URLS.PROVIDERS }).then(data =>
    llmProviderListSchema.parse(data).items
  );
}

/**
 * 新增 provider；apiKey 只有非空白时才随请求发送，响应只回密钥状态与尾号。
 * @param input id、展示信息、协议、端点、模型与可选的只写密钥
 * @returns 新增后的 provider 条目
 */
export function createLlmProvider(input: LlmProviderCreateInput): Promise<LlmProvider> {
  const body: LlmProviderCreateInput = {
    baseUrl: input.baseUrl,
    id: input.id,
    model: input.model,
    name: input.name,
    protocol: input.protocol
  };
  // 写-only 密钥：非空白才携带，空或未提供表示不录密钥
  if (input.apiKey && input.apiKey.trim() !== '') {
    body.apiKey = input.apiKey.trim();
  }
  return request<LlmProvider>({
    data: body,
    method: 'POST',
    url: LLM_URLS.PROVIDERS
  }).then(data => llmProviderSchema.parse(data));
}

/**
 * 更新 provider 元数据；id 走路径不可改，apiKey 留空或留白表示不变更。
 * @param id 目标 provider id
 * @param input 展示信息、协议、端点、模型与可选的只写密钥
 * @returns 更新后的 provider 条目
 */
export function updateLlmProvider(id: string, input: LlmProviderUpdateInput): Promise<LlmProvider> {
  const body: LlmProviderUpdateInput = {
    baseUrl: input.baseUrl,
    model: input.model,
    name: input.name,
    protocol: input.protocol
  };
  // 写-only 密钥：非空白才携带，留空表示不变更
  if (input.apiKey && input.apiKey.trim() !== '') {
    body.apiKey = input.apiKey.trim();
  }
  return request<LlmProvider>({
    data: body,
    method: 'PUT',
    url: llmProviderUrl(id)
  }).then(data => llmProviderSchema.parse(data));
}

/**
 * 删除 provider；激活中的 provider 由服务端拒绝，删除时入库密钥同事务清理。
 * @param id 目标 provider id
 */
export async function deleteLlmProvider(id: string): Promise<void> {
  await request<null>({
    method: 'DELETE',
    url: llmProviderUrl(id)
  });
}

/**
 * 激活 provider；激活唯一，重复激活幂等，激活后即时成为 AI 功能数据源。
 * @param id 目标 provider id
 * @returns 激活后的 provider 条目
 */
export function activateLlmProvider(id: string): Promise<LlmProvider> {
  return request<LlmProvider>({
    method: 'PUT',
    url: llmProviderActivateUrl(id)
  }).then(data => llmProviderSchema.parse(data));
}

/**
 * 分页检索 Prompt 版本行；查询参数中的空字符串会被剔除。
 * @param params 分页与场景、标签过滤条件；缺省取服务端默认分页
 * @param signal 供查询在切换过滤条件或离开页面时中止旧请求
 * @returns 当前页版本行与分页信息
 */
export function getPromptVersions(
  params: PromptVersionQuery = {},
  signal?: AbortSignal
): Promise<PromptVersionPage> {
  const query = {
    label: emptyToUndefined(params.label ?? ''),
    name: emptyToUndefined(params.name ?? ''),
    page: params.page,
    size: params.size
  };
  return request<PromptVersionPage>({
    params: query,
    signal,
    url: LLM_URLS.PROMPTS
  }).then(data => promptVersionPageSchema.parse(data));
}

/**
 * 登记 Prompt 新版本；版本号由服务端分配，登记后为候选待激活。
 * @param input 场景名与系统提示全文
 * @returns 已登记的版本行
 */
export function registerPromptVersion(input: PromptRegisterInput): Promise<PromptVersion> {
  return request<PromptVersion>({
    data: input,
    method: 'POST',
    url: LLM_URLS.PROMPTS
  }).then(data => promptVersionSchema.parse(data));
}

/**
 * 激活 Prompt 版本；仅候选版本可激活，已激活版本幂等返回并即时换轨。
 * @param id 版本行 id，兼容字符串与数字
 * @returns 激活后的版本行
 */
export function activatePromptVersion(id: string | number): Promise<PromptVersion> {
  return request<PromptVersion>({
    method: 'POST',
    url: promptActivateUrl(id)
  }).then(data => promptVersionSchema.parse(data));
}
