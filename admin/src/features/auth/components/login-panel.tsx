import { Button, Form, Input, Space, Typography } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { FormProps } from 'antd';

import { type CaptchaChallenge, type LoginRequest, type LoginTotpRequest, TOTP_REQUIRED_CODE, fetchCaptchaChallenge, loginRequestSchema, totpChallengeSchema } from '@/service/api';
import { ApiError } from '@/service/api-error';

interface LoginPanelProps {
  /** 账号密码登录；40305 表示进入两步验证。 */
  login: (params: LoginRequest) => Promise<void>;
  /** 向用户展示一条错误或提示文案。 */
  notify: (message: string) => void;
  /** 登录请求进行中：禁用提交按钮，避免重复提交。 */
  submitting: boolean;
  /** 两步验证第二步。 */
  verifyTotp: (params: LoginTotpRequest) => void | Promise<void>;
}

interface PasswordFormValues {
  captchaCode?: string;
  password: string;
  username: string;
}

interface TotpFormValues {
  code: string;
}

const TOTP_CHALLENGE_NOTICE = '已确认密码，请输入验证器上的 8 位验证码（或一个一次性恢复码）';

/** 登录面板：账号密码 + 图形验证码；后端要求时切换到两步验证。 */
export default function LoginPanel({ login, notify, submitting, verifyTotp }: LoginPanelProps) {
  const [captcha, setCaptcha] = useState<CaptchaChallenge | null>(null);
  const [captchaError, setCaptchaError] = useState<string | null>(null);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);

  const [passwordForm] = Form.useForm<PasswordFormValues>();
  const [totpForm] = Form.useForm<TotpFormValues>();

  const loadCaptcha = useCallback(async () => {
    setCaptchaError(null);
    try {
      setCaptcha(await fetchCaptchaChallenge());
    } catch (error) {
      setCaptcha(null);
      setCaptchaError(error instanceof Error ? error.message : '验证码加载失败');
    }
  }, []);

  useEffect(() => {
    loadCaptcha();
  }, [loadCaptcha]);

  const handlePasswordSubmit: FormProps<PasswordFormValues>['onFinish'] = async values => {
    const params = loginRequestSchema.parse({
      captchaCode: captcha?.enabled ? values.captchaCode : undefined,
      captchaId: captcha?.enabled ? captcha.captchaId : undefined,
      password: values.password,
      username: values.username
    });

    // 验证码挑战无论对错都会被后端作废，提交后一律换一张
    loadCaptcha();

    try {
      await login(params);
    } catch (error) {
      // setFieldValue(name, undefined) 不会清掉已输入的内容，用 resetFields 才能真正清空
      passwordForm.resetFields(['captchaCode']);

      if (error instanceof ApiError && error.code === TOTP_REQUIRED_CODE) {
        setChallengeToken(totpChallengeSchema.parse(error.data).challengeToken);
        notify(TOTP_CHALLENGE_NOTICE);
        return;
      }

      notify(error instanceof Error ? error.message : '登录失败，请稍后重试');
    }
  };

  const handleTotpSubmit: FormProps<TotpFormValues>['onFinish'] = async values => {
    if (!challengeToken) return;

    try {
      await verifyTotp({ challengeToken, code: values.code });
    } catch (error) {
      notify(error instanceof Error ? error.message : '验证失败，请重试');
    }
  };

  function backToPassword() {
    setChallengeToken(null);
    totpForm.resetFields();
  }

  if (challengeToken) {
    return (
      <>
        <Typography.Title className="mt-0!" level={4}>
          两步验证
        </Typography.Title>
        <Form
          className="pt-24px"
          form={totpForm}
          onFinish={handleTotpSubmit}
        >
          <Form.Item
            name="code"
            rules={[
              { message: '请输入 8 位验证码', required: true },
              { message: '验证码为 8 位数字', pattern: /^\d{8}$/ }
            ]}
          >
            <Input
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={8}
              placeholder="8 位验证码"
            />
          </Form.Item>
          <Space className="w-full justify-between">
            <Button
              onClick={backToPassword}
              type="text"
            >
              返回账号密码登录
            </Button>
            <Button
              htmlType="submit"
              type="primary"
            >
              验证并登录
            </Button>
          </Space>
        </Form>
      </>
    );
  }

  return (
    <>
      <Typography.Title className="mt-0!" level={4}>
        登录译练管理端
      </Typography.Title>
      <Form
        className="pt-24px"
        form={passwordForm}
        onFinish={handlePasswordSubmit}
      >
        <Form.Item
          name="username"
          rules={[{ message: '请输入用户名', required: true }]}
        >
          <Input
            autoComplete="username"
            placeholder="用户名"
          />
        </Form.Item>
        <Form.Item
          name="password"
          rules={[{ message: '请输入密码', required: true }]}
        >
          <Input.Password
            autoComplete="current-password"
            placeholder="密码"
          />
        </Form.Item>
        {captcha?.enabled ? (
          <Form.Item
            name="captchaCode"
            rules={[{ message: '请输入图形验证码', required: true }]}
          >
            <Space className="w-full">
              <Input
                autoComplete="off"
                maxLength={8}
                placeholder="图形验证码"
              />
              <button
                aria-label="换一张验证码"
                className="inline-flex h-32px cursor-pointer items-center border border-border rd-6px bg-container p-0"
                onClick={() => loadCaptcha()}
                title="看不清？换一张"
                type="button"
              >
                <img
                  alt="图形验证码"
                  className="h-full"
                  src={`data:image/png;base64,${captcha.imageBase64}`}
                />
              </button>
            </Space>
          </Form.Item>
        ) : null}
        {captchaError ? (
          <Typography.Paragraph className="text-error!">
            {captchaError}
            <Button
              onClick={() => loadCaptcha()}
              size="small"
              type="link"
            >
              重试
            </Button>
          </Typography.Paragraph>
        ) : null}
        <Button
          block
          htmlType="submit"
          loading={submitting || (captcha === null && captchaError === null)}
          type="primary"
        >
          登录
        </Button>
      </Form>
    </>
  );
}
