import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useState } from 'react';

import { type LoginRequest, type LoginTotpRequest, fetchLogin, fetchLoginTotp } from '@/service/api';

import { applyAccessToken } from './auth-state';
import { useAuth } from './use-auth';

/**
 * 登录流程：密码步 → （后端要求时）两步验证 → 初始化认证信息并跳回来源页。
 * @returns 密码登录与两步验证操作函数，以及提交进行中的标记
 */
export function useLogin() {
  const [loading, setLoading] = useState(false);

  const { initAuth } = useAuth();

  const search = useSearch({ from: '/(auth)/login/' });

  const navigate = useNavigate();
  const router = useRouter();

  /** 登录成功后的收尾：取用户、建菜单、让路由重新读取登录态，再跳到来源页或首页。 */
  async function finishLogin(accessToken: string) {
    applyAccessToken(accessToken);

    const info = await initAuth();

    if (!info) {
      applyAccessToken(null);
      throw new Error('登录成功但无法读取当前用户，请重试');
    }

    await router.invalidate();

    await navigate({ to: search.redirect || '/', replace: true });
  }

  /**
   * 账号密码登录。
   * @throws ApiError 凭据或验证码错误、限流等，message 可直接展示；40305 表示需要两步验证，data 为 challengeToken
   * @throws ZodError 请求参数不符合 schema
   * @throws Error 登录成功但无法读取当前用户
   */
  async function login(params: LoginRequest) {
    if (loading) return;

    setLoading(true);

    try {
      const data = await fetchLogin(params);

      await finishLogin(data.accessToken);
    } finally {
      setLoading(false);
    }
  }

  /** 两步验证第二步：8 位动态码或恢复码。 */
  async function verifyTotp(params: LoginTotpRequest) {
    if (loading) return;

    setLoading(true);

    try {
      const data = await fetchLoginTotp(params);

      await finishLogin(data.accessToken);
    } finally {
      setLoading(false);
    }
  }

  return {
    loading,
    login,
    verifyTotp
  };
}
