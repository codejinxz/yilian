import { cacheTabs, useMenus } from '@shell/layouts';
import { useAtom } from 'jotai';

import { useUserInfoQuery } from '@/service/api';
import { queryClient } from '@/service/queryClient';
import { localStg } from '@/utils/storage';

import { applyAccessToken, authAtom } from './auth-state';
import { logoutRemoteFirst } from './logout';

export { authAtom } from './auth-state';
export { getAccessToken } from './token-store';

/**
 * 认证态：登录、初始化与登出的统一入口，路由上下文与界面都从这里读取状态。
 * @returns 登录态、当前用户信息与初始化 / 登出操作
 */
export function useAuth() {
  const [state, setState] = useAtom(authAtom);

  const { clearMenus, getHomeRoute, home, initMenus } = useMenus();

  const isLoggedIn = Boolean(state.token);

  const { data: userInfo, refetch } = useUserInfoQuery();

  /** 取当前用户并建好菜单；拿不到用户（未登录或 token 失效）返回 null。 */
  async function initAuth() {
    try {
      const { data } = await refetch();

      if (!data) {
        return null;
      }

      await initMenus(data);

      setState(prev => ({ ...prev, initialized: true }));

      return data;
    } catch {
      return null;
    }
  }

  /** 退出登录：先吊销后端会话再清本地态（见 logoutRemoteFirst）。 */
  async function logout() {
    if (userInfo) {
      localStg.set('lastLoginUserId', userInfo.userId);
    }

    await logoutRemoteFirst(() => {
      queryClient.clear();

      setState(prev => ({ ...prev, initialized: false, token: '' }));

      applyAccessToken(null);
      clearMenus();
      cacheTabs();
    });
  }

  return {
    token: state.token,
    userInfo: userInfo || undefined,
    isLoggedIn,
    logout,
    getHomeRoute,
    homeRoute: home,
    initMenus,
    initAuth,
    isAuthInitialized: state.initialized
  };
}
