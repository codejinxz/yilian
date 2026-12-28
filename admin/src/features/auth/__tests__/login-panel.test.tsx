import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LoginPanel from '@/features/auth/components/login-panel';
import { fetchLogin, fetchLoginTotp } from '@/service/api';
import { type FetchMock, envelopeResponse, installFetchMock } from '@/test/http-mock';
import { resetAuthState } from '@/test/auth-reset';

const captchaData = { captchaId: 'cap-1', enabled: true, imageBase64: 'AAAA' };

const authResponse = {
  accessToken: 'access-after-login',
  expiresIn: 900,
  tokenType: 'Bearer',
  user: { id: '1', passwordChanged: true, role: 'ADMIN', username: 'admin' }
};

/** 用真实的 API 函数驱动面板：只替换 fetch 这一层网络边界。 */
function renderPanel() {
  const notify = vi.fn();
  render(
    <LoginPanel
      login={async params => {
        await fetchLogin(params);
      }}
      notify={notify}
      submitting={false}
      verifyTotp={async params => {
        await fetchLoginTotp(params);
      }}
    />
  );
  return { notify };
}

async function fillPasswordStep(captchaCode: string | null = 'wxyz') {
  const user = await screen.findByPlaceholderText('用户名');
  fireEvent.change(user, { target: { value: 'admin' } });
  fireEvent.change(screen.getByPlaceholderText('密码'), { target: { value: 'secret' } });
  if (captchaCode !== null) {
    fireEvent.change(await screen.findByPlaceholderText('图形验证码'), { target: { value: captchaCode } });
  }
}

describe('登录面板', () => {
  let mock: FetchMock;

  beforeEach(() => {
    resetAuthState();
    document.cookie = 'XSRF-TOKEN=csrf-cookie; Path=/';
    mock = installFetchMock();
    mock.respondWith(call => {
      if (call.url === '/api/auth/captcha-image') {
        return envelopeResponse(200, { code: 0, data: { ...captchaData, captchaId: `cap-${mock.calls.length}` }, message: 'success' });
      }
      return envelopeResponse(200, { code: 0, data: authResponse, message: 'success' });
    });
  });

  it('[AC-2] 展示验证码图片，点「换一张」重新拉取', async () => {
    renderPanel();

    const image = await screen.findByRole('img', { name: '图形验证码' });
    expect(image).toHaveAttribute('src', 'data:image/png;base64,AAAA');

    fireEvent.click(screen.getByRole('button', { name: '换一张验证码' }));

    await waitFor(() => {
      expect(mock.calls.filter(call => call.url === '/api/auth/captcha-image')).toHaveLength(2);
    });
  });

  it('[AC-2] 密码正确但需两步验证：进入验证码第二步并用 challengeToken 完成登录', async () => {
    mock.respondWith(call => {
      if (call.url === '/api/auth/captcha-image') {
        return envelopeResponse(200, { code: 0, data: captchaData, message: 'success' });
      }
      if (call.url === '/api/auth/login') {
        return envelopeResponse(403, {
          code: 40305,
          data: { challengeToken: 'challenge-1', expiresIn: 300 },
          message: '需要两步验证'
        });
      }
      return envelopeResponse(200, { code: 0, data: authResponse, message: 'success' });
    });
    const { notify } = renderPanel();
    await fillPasswordStep();

    fireEvent.click(screen.getByRole('button', { name: /登\s*录$/ }));

    const codeInput = await screen.findByPlaceholderText('8 位验证码');
    expect(notify).toHaveBeenCalledWith('已确认密码，请输入验证器上的 8 位验证码（或一个一次性恢复码）');

    fireEvent.change(codeInput, { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: '验证并登录' }));

    await waitFor(() => {
      expect(mock.calls.some(call => call.url === '/api/auth/login/totp')).toBe(true);
    });
    expect(mock.calls.find(call => call.url === '/api/auth/login')?.body).toEqual({
      captchaCode: 'wxyz',
      captchaId: 'cap-1',
      password: 'secret',
      username: 'admin'
    });
    expect(mock.calls.find(call => call.url === '/api/auth/login/totp')?.body).toEqual({
      challengeToken: 'challenge-1',
      code: '12345678'
    });
  });

  it('[AC-2] 验证码错误：提示后端文案，清空验证码输入并换一张', async () => {
    let loginAttempts = 0;
    mock.respondWith(call => {
      if (call.url === '/api/auth/captcha-image') {
        return envelopeResponse(200, { code: 0, data: captchaData, message: 'success' });
      }
      loginAttempts += 1;
      return envelopeResponse(400, { code: 40000, data: null, message: '验证码错误' });
    });
    const { notify } = renderPanel();
    await fillPasswordStep('wrong');

    fireEvent.click(screen.getByRole('button', { name: /登\s*录$/ }));

    await waitFor(() => {
      expect(notify).toHaveBeenCalledWith('验证码错误');
    });
    expect(loginAttempts).toBe(1);
    expect(screen.queryByPlaceholderText('8 位验证码')).toBeNull();
    await waitFor(() => {
      expect(screen.getByPlaceholderText('图形验证码')).toHaveValue('');
    });
    // 验证码挑战提交后即作废：首屏一张、提交后再换一张
    expect(mock.calls.filter(call => call.url === '/api/auth/captcha-image').length).toBeGreaterThanOrEqual(2);
  });

  it('[AC-2] 验证码开关关闭：不显示验证码，登录请求不带验证码字段', async () => {
    mock.respondWith(call => {
      if (call.url === '/api/auth/captcha-image') {
        return envelopeResponse(200, { code: 0, data: { ...captchaData, enabled: false }, message: 'success' });
      }
      return envelopeResponse(200, { code: 0, data: authResponse, message: 'success' });
    });
    renderPanel();
    await waitFor(() => {
      expect(mock.calls.some(call => call.url === '/api/auth/captcha-image')).toBe(true);
    });
    await fillPasswordStep(null);
    await waitFor(() => {
      expect(screen.queryByRole('img', { name: '图形验证码' })).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /登\s*录$/ }));

    await waitFor(() => {
      expect(mock.calls.some(call => call.url === '/api/auth/login')).toBe(true);
    });
    expect(mock.calls.find(call => call.url === '/api/auth/login')?.body).toEqual({ password: 'secret', username: 'admin' });
  });

  it('[AC-2] 空表单被必填校验拦下，不发登录请求', async () => {
    renderPanel();
    // 提交按钮在验证码加载完成前处于 loading（不可点），先等图片出来
    await screen.findByRole('img', { name: '图形验证码' });
    await screen.findByPlaceholderText('用户名');

    fireEvent.click(screen.getByRole('button', { name: /登\s*录$/ }));

    expect(await screen.findAllByText('请输入用户名')).not.toHaveLength(0);
    expect(await screen.findAllByText('请输入密码')).not.toHaveLength(0);
    expect(mock.calls.some(call => call.url === '/api/auth/login')).toBe(false);
  });

  it('[AC-2] 验证码加载失败：显示错误并可重试', async () => {
    let captchaRequests = 0;
    mock.respondWith(call => {
      if (call.url === '/api/auth/captcha-image' && captchaRequests === 0) {
        captchaRequests += 1;
        return new Response('boom', { status: 500 });
      }
      return envelopeResponse(200, { code: 0, data: captchaData, message: 'success' });
    });
    renderPanel();

    expect(await screen.findByText('服务响应异常，请稍后重试')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^重\s*试$/ }));

    expect(await screen.findByRole('img', { name: '图形验证码' })).toBeInTheDocument();
  });
});
