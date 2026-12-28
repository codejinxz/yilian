import { z } from 'zod';

/** BIGINT ID 对外序列化为字符串；同时兼容 number，输出统一为 string。 */
export const idSchema = z
  .union([z.string().min(1), z.number().int().nonnegative()])
  .transform(value => String(value));

export const userRoleSchema = z.enum(['USER', 'ADMIN']);

/** 当前用户：`GET /auth/me` 与登录响应里的 `user` 同形（docs/API.md §4.2、§4.5）。 */
export const currentUserSchema = z.object({
  id: idSchema,
  passwordChanged: z.boolean().optional().default(false),
  role: userRoleSchema,
  username: z.string().min(1)
});

export type CurrentUser = z.infer<typeof currentUserSchema>;

/** 登录 / 两步验证 / 刷新的响应：refresh 凭据不进响应体，只经 Set-Cookie 写入 HttpOnly Cookie。 */
export const authResponseSchema = z.object({
  accessToken: z.string().min(1),
  expiresIn: z.number().int().positive(),
  // 恢复码登录时回显剩余数量；普通登录与刷新为 null 或缺省
  remainingRecoveryCodes: z.number().int().nonnegative().nullable().optional(),
  tokenType: z.string().min(1),
  user: currentUserSchema
});

export type AuthResponse = z.infer<typeof authResponseSchema>;

/** 40305 的 data：challengeToken 只代表密码已验证，不是 access token，5 分钟过期。 */
export const totpChallengeSchema = z.object({
  challengeToken: z.string().min(1),
  expiresIn: z.number().int().positive()
});

/** 图形验证码挑战：imageBase64 不含 data: 前缀；enabled 为 false 时后端不校验验证码。 */
export const captchaChallengeSchema = z.object({
  captchaId: z.string().min(1),
  enabled: z.boolean(),
  imageBase64: z.string().min(1)
});

export type CaptchaChallenge = z.infer<typeof captchaChallengeSchema>;

/** 登录请求；验证码开关开启时必须带 captchaId 与 captchaCode。 */
export const loginRequestSchema = z.object({
  captchaCode: z.string().trim().max(8).optional(),
  captchaId: z.string().max(64).optional(),
  password: z.string().min(1, '请输入密码').max(72),
  username: z.string().trim().min(1, '请输入用户名').max(64)
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** 两步验证第二步：code 为 8 位数字，动态码与一次性恢复码都接受。 */
export const loginTotpRequestSchema = z.object({
  challengeToken: z.string().min(1),
  code: z.string().trim().regex(/^\d{8}$/, '验证码为 8 位数字')
});

export type LoginTotpRequest = z.infer<typeof loginTotpRequestSchema>;

/** 需要两步验证的业务码（docs/API.md §1.3）。 */
export const TOTP_REQUIRED_CODE = 40305;
