import { z } from 'zod';

import { idSchema, isoDateTimeSchema, pageResponseSchema, userRoleSchema } from '@/service/api/common';

/** 管理端用户行；attemptsCount 为可选展示字段。 */
export const adminUserSchema = z.object({
  attemptsCount: z.number().int().optional(),
  createdAt: isoDateTimeSchema,
  deleted: z.boolean(),
  disabledReason: z.string().nullable(),
  email: z.string().nullable(),
  enabled: z.boolean(),
  id: idSchema,
  lastLoginAt: isoDateTimeSchema.nullable(),
  role: userRoleSchema,
  totpEnabled: z.boolean(),
  username: z.string()
});

/** 管理端用户行类型。 */
export type AdminUser = z.infer<typeof adminUserSchema>;

/** 管理端用户分页响应。 */
export const adminUserPageSchema = pageResponseSchema(adminUserSchema);

/** 管理员重置密码回执：临时口令明文只随本次响应返回一次。 */
export const adminPasswordResetSchema = z.object({
  temporaryPassword: z.string().min(1),
  userId: idSchema,
  username: z.string()
});

/** 管理员重置密码回执类型。 */
export type AdminPasswordReset = z.infer<typeof adminPasswordResetSchema>;

/** 停用或恢复账号请求：原因必填并写入审计。 */
export const userStatusRequestSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().trim().min(1, '请填写原因').max(255)
});

/** 停用或恢复账号请求类型。 */
export type UserStatusRequest = z.infer<typeof userStatusRequestSchema>;

/** 变更角色请求：原因必填并写入审计。 */
export const userRoleRequestSchema = z.object({
  reason: z.string().trim().min(1, '请填写原因').max(255),
  role: userRoleSchema
});

/** 变更角色请求类型。 */
export type UserRoleRequest = z.infer<typeof userRoleRequestSchema>;

/** 带必填原因的写请求：重置密码、重置两步验证与软删账号共用。 */
export const reasonRequestSchema = z.object({
  reason: z.string().trim().min(1, '请填写原因').max(255)
});

/** 带必填原因的写请求类型。 */
export type ReasonRequest = z.infer<typeof reasonRequestSchema>;

/** 查看答题原文请求：原因必填并写入审计。 */
export const rawAttemptRequestSchema = z.object({
  reason: z.string().trim().min(1, '请填写原因')
});

/** 查看答题原文请求类型。 */
export type RawAttemptRequest = z.infer<typeof rawAttemptRequestSchema>;

/** 用户列表查询：分页、关键字、角色与状态筛选。 */
export const adminUserQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  page: z.number().int().positive().optional(),
  role: userRoleSchema.optional(),
  size: z.number().int().positive().max(100).optional(),
  status: z.enum(['active', 'disabled', 'deleted']).optional()
});

/** 用户列表查询类型。 */
export type AdminUserQuery = z.infer<typeof adminUserQuerySchema>;

/** 用户练习记录汇总：四项指标、近 30 天热区与最近作答。 */
export const userAttemptSummarySchema = z.object({
  heat: z.array(z.number().int().nonnegative()).length(30),
  items: z
    .array(
      z.object({
        attemptId: z.string(),
        createdAt: isoDateTimeSchema,
        kind: z.enum(['FIRST', 'RETRY', 'REVEAL']),
        mode: z.enum(['CLOZE', 'FREE']),
        ref: z.string().nullable(),
        score: z.number().nullable(),
        sentenceId: z.string(),
        zh: z.string()
      })
    )
    .max(8),
  metrics: z.object({
    activeDays30: z.number().int().nonnegative(),
    avgScore: z.number().int().nonnegative().nullable(),
    streakDays: z.number().int().nonnegative(),
    totalAttempts: z.number().int().nonnegative()
  })
});

/** 用户练习记录汇总类型。 */
export type UserAttemptSummary = z.infer<typeof userAttemptSummarySchema>;

/** 查看答题原文回执：作答原文、最新判分与审计行 id。 */
export const rawAttemptSchema = z.object({
  answer: z.unknown(),
  attemptId: z.string(),
  auditId: idSchema,
  grading: z
    .object({
      id: idSchema,
      result: z.unknown(),
      score: z.number().nullable()
    })
    .nullable(),
  sentenceId: z.string(),
  userId: idSchema
});

/** 查看答题原文回执类型。 */
export type RawAttempt = z.infer<typeof rawAttemptSchema>;

/** 邀请码列表项：服务端只存哈希，列表只给展示前缀不给明文。 */
export const inviteSummarySchema = z.object({
  codePrefix: z.string().min(1),
  createdAt: isoDateTimeSchema,
  used: z.boolean(),
  usedBy: z.string().nullable()
});

/** 邀请码列表项类型。 */
export type InviteSummary = z.infer<typeof inviteSummarySchema>;

/** 邀请码列表响应。 */
export const inviteListSchema = z.object({
  items: z.array(inviteSummarySchema)
});

/** 邀请码列表响应类型。 */
export type InviteList = z.infer<typeof inviteListSchema>;

/** 新生成的邀请码：明文 code 只在本响应中出现一次。 */
export const createdInviteSchema = z.object({
  code: z.string().min(1),
  codePrefix: z.string().min(1),
  createdAt: isoDateTimeSchema
});

/** 新生成的邀请码类型。 */
export type CreatedInvite = z.infer<typeof createdInviteSchema>;

/** 账号导出中的个人设置块。 */
const accountSettingsSchema = z.object({
  dailyGoal: z.union([z.literal(1), z.literal(3), z.literal(5)]),
  desiredRetention: z.number().min(0.8).max(0.97),
  notificationsEnabled: z.boolean(),
  ratingStandard: z.enum(['TEM8', 'CATTI', 'IELTS']),
  theme: z.enum(['paper', 'night']),
  timezone: z.string().min(1)
});

/**
 * 服务端账号数据导出：顶层块严格校验，练习域切片按宽松记录保留，
 * 避免服务端新增字段导致整包下载失败。
 */
export const accountExportSchema = z.object({
  account: z.object({
    createdAtUtc: isoDateTimeSchema,
    email: z.string().nullable(),
    id: idSchema,
    settings: accountSettingsSchema,
    username: z.string().min(1)
  }),
  appeals: z.array(z.record(z.string(), z.unknown())),
  attemptGradings: z.array(z.record(z.string(), z.unknown())),
  attempts: z.array(z.record(z.string(), z.unknown())),
  exportedAtUtc: isoDateTimeSchema,
  reviewCards: z.array(z.record(z.string(), z.unknown())),
  schemaVersion: z.number().int().positive()
});

/** 服务端账号数据导出类型。 */
export type AccountExport = z.infer<typeof accountExportSchema>;
