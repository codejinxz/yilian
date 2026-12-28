/** 认证端点（docs/API.md §4）；路径相对同源 API 根 /api。 */
export const AUTH_URLS = {
  CAPTCHA: '/auth/captcha-image',
  LOGIN: '/auth/login',
  LOGIN_TOTP: '/auth/login/totp',
  REFRESH: '/auth/refresh',
  LOGOUT: '/auth/logout',
  ME: '/auth/me'
} as const;
