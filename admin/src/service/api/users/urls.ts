/** 管理端用户、邀请码与单用户导出端点；路径相对同源 API 根 /api。 */
export const USER_URLS = {
  ATTEMPTS: (userId: string) => `/admin/users/${encodeURIComponent(userId)}/attempts`,
  DELETE: (userId: string) => `/admin/users/${encodeURIComponent(userId)}`,
  EXPORT: (userId: string) => `/admin/users/${encodeURIComponent(userId)}/export`,
  INVITES: '/admin/invites',
  LIST: '/admin/users',
  RAW_ATTEMPT: (attemptId: string) => `/admin/attempts/${encodeURIComponent(attemptId)}/raw`,
  RESET_2FA: (userId: string) => `/admin/users/${encodeURIComponent(userId)}/reset-2fa`,
  RESET_PASSWORD: (userId: string) => `/admin/users/${encodeURIComponent(userId)}/reset-password`,
  ROLE: (userId: string) => `/admin/users/${encodeURIComponent(userId)}/role`,
  STATUS: (userId: string) => `/admin/users/${encodeURIComponent(userId)}/status`
} as const;
