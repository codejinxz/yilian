/** LLM 配置、用量、provider 目录与 Prompt 版本端点；路径相对同源 API 根 /api。 */
export const LLM_URLS = {
  CONFIG: '/admin/llm/config',
  PROMPTS: '/admin/prompts',
  PROVIDERS: '/admin/llm/providers',
  USAGE: '/admin/llm/usage'
} as const;

/**
 * 拼接单个 provider 的端点路径。
 * @param id provider 目录内唯一 id
 * @returns 相对 /api 的 provider 资源路径
 */
export function llmProviderUrl(id: string): string {
  return `${LLM_URLS.PROVIDERS}/${encodeURIComponent(id)}`;
}

/**
 * 拼接单个 provider 的激活端点路径。
 * @param id provider 目录内唯一 id
 * @returns 相对 /api 的激活端点路径
 */
export function llmProviderActivateUrl(id: string): string {
  return `${llmProviderUrl(id)}/activate`;
}

/**
 * 拼接单个 Prompt 版本的激活端点路径。
 * @param id 版本行 id，兼容字符串与数字
 * @returns 相对 /api 的激活端点路径
 */
export function promptActivateUrl(id: string | number): string {
  return `${LLM_URLS.PROMPTS}/${encodeURIComponent(String(id))}/activate`;
}
