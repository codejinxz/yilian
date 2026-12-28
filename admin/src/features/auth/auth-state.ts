import { atom } from 'jotai';

import { setAtomValue } from '@skyroc/core-state';

import { ApiError } from '@/service/api-error';
import { AUTH_URLS } from '@/service/api/auth/urls';
import { authResponseSchema } from '@/service/api/auth/schema';
import { request } from '@/service/http';

import { getAccessToken, setAccessToken } from './token-store';

/** 认证态：是否已完成首次认证初始化，以及当前内存中的 access token。 */
export interface AuthState {
  /** 是否已完成首次认证初始化（拿到当前用户并建好菜单）。 */
  initialized: boolean;
  /** 内存中的 access token；空值表示未登录。 */
  token: string | null;
}

export const authAtom = atom<AuthState>({ initialized: false, token: getAccessToken() });

let coldStartFailed = false;
let coldStartRequest: Promise<boolean> | null = null;

/**
 * 同时写内存与认证 atom；登录成功、刷新成功与清态都走这里，界面据此重算登录态。
 * @param token 新的 access token；null 表示清空登录态
 */
export function applyAccessToken(token: string | null): void {
  setAccessToken(token);
  if (token) {
    coldStartFailed = false;
  }
  setAtomValue(authAtom, prev => ({ ...prev, token }));
}

/**
 * 用 HttpOnly refresh Cookie 换新 access token 并写入内存。
 * @returns 是否换取成功；失败不动现有状态
 */
export async function renewAccessToken(): Promise<boolean> {
  try {
    const data = await request(AUTH_URLS.REFRESH, { method: 'POST', schema: authResponseSchema });
    applyAccessToken(data.accessToken);
    return true;
  } catch {
    return false;
  }
}

/**
 * 冷启动恢复：页面刷新后内存里没有 token，用 refresh Cookie 试换一次。
 * 失败结果缓存在内存里，直到下次成功写入 token；避免匿名用户每切一个路由都打一次刷新请求。
 * @returns 当前是否持有有效登录态
 */
export async function restoreSession(): Promise<boolean> {
  if (getAccessToken()) {
    return true;
  }
  if (coldStartFailed) {
    return false;
  }
  coldStartRequest ??= renewAccessToken()
    .then(ok => {
      if (!ok) {
        coldStartFailed = true;
      }
      return ok;
    })
    .finally(() => {
      coldStartRequest = null;
    });
  return coldStartRequest;
}

/**
 * access token 过期（40100）时换新一次；供直接走 fetch 的调用方使用。
 * @param error 请求抛出的错误，仅 40100 的 ApiError 会触发续签
 * @returns 是否续签成功；非 40100 或续签失败返回 false
 */
export async function renewOnExpired(error: unknown): Promise<boolean> {
  return error instanceof ApiError && error.code === 40100 ? renewAccessToken() : false;
}
