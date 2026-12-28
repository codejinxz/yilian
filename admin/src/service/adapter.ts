import type { RequestAdapter } from '@skyroc/service';

import { showErrorMessage, showErrorModal } from '@/config';
import { applyAccessToken, renewAccessToken } from '@/features/auth/auth-state';
import { getAccessToken } from '@/features/auth/token-store';
import { getRouter } from '@/features/router/router-ref';
import { $t } from '@/locales';

import { AUTH_URLS } from './api/auth/urls';

/**
 * refresh 凭据在 HttpOnly Cookie 里，JS 读不到；RequestAdapter 要求同步返回 refresh token 字符串，
 * 这里固定给一个非空占位以满足接口，实际续签由 fetchRefreshToken 带 Cookie 完成；请求层不检查占位内容。
 */
const REFRESH_TOKEN_CARRIED_BY_COOKIE = 'cookie';

function showRequestErrorMessage(msg: string, onClose?: () => void) {
  if (onClose) {
    showErrorMessage({ content: msg, onClose });
    return;
  }

  showErrorMessage(msg);
}

function showRequestErrorModal(options: Parameters<RequestAdapter['showErrorModal']>[0]) {
  showErrorModal({
    content: options.content,
    keyboard: false,
    maskClosable: options.maskClosable ?? false,
    okText: $t('common.confirm'),
    onCancel() {
      options.onConfirm();
    },
    onOk() {
      options.onConfirm();
    },
    title: options.title
  });
}

/**
 * 把 Skyroc 请求层的认证钩子接到译练后端：access token 只存内存，续签靠 refresh Cookie，
 * 续签失败后的跳转经 /login-out 路由统一清态。
 */
export const antdAdapter: RequestAdapter = {
  async fetchRefreshToken() {
    if (!(await renewAccessToken())) {
      throw new Error('refresh token rejected');
    }
    return { refreshToken: REFRESH_TOKEN_CARRIED_BY_COOKIE, token: getAccessToken() ?? '' };
  },
  getCurrentPath() {
    return getRouter().state.location.href;
  },
  getRefreshToken() {
    return REFRESH_TOKEN_CARRIED_BY_COOKIE;
  },
  getToken() {
    return getAccessToken();
  },
  redirectToLogin(redirectPath?: string) {
    getRouter().navigate({ search: { redirect: redirectPath }, to: '/login-out' });
  },
  refreshTokenUrl: AUTH_URLS.REFRESH,
  resetAuth() {
    applyAccessToken(null);
  },
  setAuth(tokens) {
    applyAccessToken(tokens.token);
  },
  showErrorMessage: showRequestErrorMessage,
  showErrorModal: showRequestErrorModal,
  t(key: string) {
    return $t(key);
  }
};
