/** 运维端点；路径相对同源 API 根 /api。 */
export const OPS_URLS = {
  RATE_LIMITS: '/admin/ops/rate-limits',
  SESSIONS: '/admin/ops/sessions',
  SESSION_REVOKE: (sessionId: string) => `/admin/ops/sessions/${encodeURIComponent(sessionId)}`
} as const;
