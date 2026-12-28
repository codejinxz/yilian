import { z } from 'zod';

import { renewOnExpired } from '@/features/auth/auth-state';
import { getAccessToken } from '@/features/auth/token-store';
import { request } from '@/service/http';

import {
  type AuthResponse,
  type CaptchaChallenge,
  type CurrentUser,
  type LoginRequest,
  type LoginTotpRequest,
  authResponseSchema,
  captchaChallengeSchema,
  currentUserSchema,
  loginRequestSchema,
  loginTotpRequestSchema
} from './schema';
import { AUTH_URLS } from './urls';

/**
 * 图形验证码挑战；验证码图片以 base64 返回，由页面拼 data URL 展示。
 * @param signal 可选中止信号，透传给底层 fetch；当前调用方未传入
 * @returns 验证码 id、是否启用校验与图片 base64
 */
export function fetchCaptchaChallenge(signal?: AbortSignal): Promise<CaptchaChallenge> {
  return request(AUTH_URLS.CAPTCHA, { method: 'GET', schema: captchaChallengeSchema, signal });
}

/**
 * 账号密码登录（验证码开关开启时带验证码）。
 * @param params 用户名、密码与可选的验证码 id / 字符
 * @returns 登录响应；refresh 凭据只经 Set-Cookie 写入 HttpOnly Cookie
 * @throws ApiError 业务码 40305 表示需要两步验证，data 为 totpChallengeSchema
 * @throws ZodError 请求参数或响应体不符合 schema
 */
export function fetchLogin(params: LoginRequest): Promise<AuthResponse> {
  return request(AUTH_URLS.LOGIN, {
    body: loginRequestSchema.parse(params),
    method: 'POST',
    schema: authResponseSchema
  });
}

/**
 * 两步验证第二步：凭 challengeToken 提交 8 位动态码或恢复码。
 * @param params 密码步拿到的 challengeToken 与 8 位验证码
 * @returns 登录响应；refresh 凭据只经 Set-Cookie 写入 HttpOnly Cookie
 * @throws ApiError 验证码错误、过期或限流等
 * @throws ZodError 请求参数或响应体不符合 schema
 */
export function fetchLoginTotp(params: LoginTotpRequest): Promise<AuthResponse> {
  return request(AUTH_URLS.LOGIN_TOTP, {
    body: loginTotpRequestSchema.parse(params),
    method: 'POST',
    schema: authResponseSchema
  });
}

/**
 * 登出：吊销该用户全部 refresh 会话并清 Cookie；失败时抛 ApiError，由调用方决定是否仍然清理本地态。
 * @throws ApiError 后端未确认登出或请求失败
 */
export async function fetchLogout(): Promise<void> {
  await request(AUTH_URLS.LOGOUT, { method: 'POST', schema: z.null() });
}

async function fetchCurrentUser(): Promise<CurrentUser> {
  try {
    return await request(AUTH_URLS.ME, { method: 'GET', schema: currentUserSchema });
  } catch (error) {
    // 会话进行中 access token 过期（40100）时换新一次再取，避免返回 401 被误判为未登录
    if (await renewOnExpired(error)) {
      return request(AUTH_URLS.ME, { method: 'GET', schema: currentUserSchema });
    }
    throw error;
  }
}

/**
 * 当前登录用户；未持有 token 时直接返回 null，不发请求。
 * 译练只有 USER、ADMIN 两种角色，没有按钮级权限，roles 只承载这一项。
 * @returns 框架需要的用户信息；未登录时为 null
 */
export async function fetchGetUserInfo(): Promise<Api.Auth.UserInfo | null> {
  if (!getAccessToken()) {
    return null;
  }
  const user = await fetchCurrentUser();
  return {
    buttons: [],
    nickname: user.username,
    roles: [user.role],
    userId: user.id,
    userName: user.username
  };
}
