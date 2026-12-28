/**
 * access token 只保存在模块内存里：页面刷新即丢失，由 HttpOnly refresh Cookie 重新换取。
 * 不写入 localStorage、sessionStorage 或可读 Cookie，避免被同源脚本读走。
 */
let accessToken: string | null = null;

/**
 * 当前内存中的 access token。
 * @returns access token；未登录为 null
 */
export function getAccessToken(): string | null {
  return accessToken;
}

/**
 * 写入或清空内存中的 access token。
 * @param token 新的 access token；null 表示清空
 */
export function setAccessToken(token: string | null): void {
  accessToken = token;
}
