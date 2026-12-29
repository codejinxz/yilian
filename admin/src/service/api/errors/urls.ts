/** 异常日志端点；路径相对同源 API 根 /api。 */
export const ERROR_LOG_URLS = {
  DETAIL: (id: string) => `/admin/error-logs/${encodeURIComponent(id)}`,
  LIST: '/admin/error-logs'
} as const;
