/** 管理端申诉端点；路径相对同源 API 根 /api。 */
export const APPEAL_URLS = {
  DECISION: (appealId: string) => `/admin/appeals/${encodeURIComponent(appealId)}/decision`,
  LIST: '/admin/appeals'
} as const;
