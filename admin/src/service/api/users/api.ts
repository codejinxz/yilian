import { renewAccessToken } from '@/features/auth/auth-state';
import { getAccessToken } from '@/features/auth/token-store';
import type { PageResponse } from '@/service/api/common';
import { ApiError } from '@/service/api-error';
import { API_BASE_URL } from '@/service/http';
import { request } from '@/service/request';

import {
  type AccountExport,
  type AdminPasswordReset,
  type AdminUser,
  type AdminUserQuery,
  type CreatedInvite,
  type InviteList,
  type InviteSummary,
  type RawAttempt,
  type RawAttemptRequest,
  type ReasonRequest,
  type UserAttemptSummary,
  type UserRoleRequest,
  type UserStatusRequest,
  accountExportSchema,
  adminPasswordResetSchema,
  adminUserPageSchema,
  adminUserSchema,
  createdInviteSchema,
  inviteListSchema,
  rawAttemptRequestSchema,
  rawAttemptSchema,
  reasonRequestSchema,
  userAttemptSummarySchema,
  userRoleRequestSchema,
  userStatusRequestSchema
} from './schema';
import { USER_URLS } from './urls';

/** 导出请求超时；整包 JSON 单人量级小，弱网下放宽到 30 秒。 */
const ADMIN_EXPORT_TIMEOUT_MS = 30_000;

interface ExportErrorEnvelope {
  code?: number;
  message?: string;
}

type ExportAttempt =
  | { body: unknown; kind: 'ok' }
  | { envelope: ExportErrorEnvelope; kind: 'error' }
  | { envelope: ExportErrorEnvelope; kind: 'expired' };

/**
 * 管理端用户列表。
 * @param params 分页、关键字、角色与状态筛选；未提供的字段不参与查询
 * @param signal 供 TanStack Query 在翻页或改筛选时取消旧请求
 * @returns 当前页用户与分页信息
 */
export function getAdminUsers(
  params: AdminUserQuery = {},
  signal?: AbortSignal
): Promise<PageResponse<AdminUser>> {
  return request<PageResponse<AdminUser>>({ params, signal, url: USER_URLS.LIST }).then(data =>
    adminUserPageSchema.parse(data)
  );
}

/**
 * 停用或恢复账号；停用必须填写原因。
 * @param userId 目标用户 id
 * @param body 启停状态与审计原因
 * @returns 更新后的用户
 */
export function updateUserStatus(userId: string, body: UserStatusRequest): Promise<AdminUser> {
  return request<AdminUser>({
    data: userStatusRequestSchema.parse(body),
    method: 'PATCH',
    url: USER_URLS.STATUS(userId)
  }).then(data => adminUserSchema.parse(data));
}

/**
 * 变更角色。
 * @param userId 目标用户 id
 * @param body 目标角色与审计原因
 * @returns 更新后的用户
 */
export function updateUserRole(userId: string, body: UserRoleRequest): Promise<AdminUser> {
  return request<AdminUser>({
    data: userRoleRequestSchema.parse(body),
    method: 'PATCH',
    url: USER_URLS.ROLE(userId)
  }).then(data => adminUserSchema.parse(data));
}

/**
 * 管理员重置用户密码：服务端生成一次性临时口令，目标用户回到强制改密态并全部下线。
 * 明文只随本响应返回一次，调用方须提示管理员立即转交。
 * @param userId 目标用户 id
 * @param body 审计原因
 * @returns 一次性临时口令与目标用户
 */
export function resetAdminUserPassword(userId: string, body: ReasonRequest): Promise<AdminPasswordReset> {
  return request<AdminPasswordReset>({
    data: reasonRequestSchema.parse(body),
    method: 'POST',
    url: USER_URLS.RESET_PASSWORD(userId)
  }).then(data => adminPasswordResetSchema.parse(data));
}

/**
 * 管理员重置用户两步验证：清空 TOTP 注册与全部恢复码并吊销全部会话，目标用户重新走注册流程。
 * @param userId 目标用户 id
 * @param body 审计原因
 */
export async function resetAdminUser2fa(userId: string, body: ReasonRequest): Promise<void> {
  await request<unknown>({
    data: reasonRequestSchema.parse(body),
    method: 'POST',
    url: USER_URLS.RESET_2FA(userId)
  });
}

/**
 * 软删账号；删除必须填写原因，30 天冷静期的语义由服务端保证。
 * @param userId 目标用户 id
 * @param body 删除原因
 * @returns 软删后的用户
 */
export function deleteAdminUser(userId: string, body: ReasonRequest): Promise<AdminUser> {
  return request<AdminUser>({
    data: reasonRequestSchema.parse(body),
    method: 'DELETE',
    url: USER_URLS.DELETE(userId)
  }).then(data => adminUserSchema.parse(data));
}

/**
 * 某用户的练习记录与四项指标（管理端用户抽屉）。
 * @param userId 目标用户 id
 * @param signal 供 TanStack Query 取消旧请求
 * @returns 指标、近 30 天热区与最近作答
 */
export function getUserAttempts(userId: string, signal?: AbortSignal): Promise<UserAttemptSummary> {
  return request<UserAttemptSummary>({ signal, url: USER_URLS.ATTEMPTS(userId) }).then(data =>
    userAttemptSummarySchema.parse(data)
  );
}

/**
 * 查看答题原文；必须提供原因并写入审计。
 * @param attemptId 答题提交 id
 * @param body 查看原因
 * @returns 原文、最新判分与审计行 id
 */
export function getRawAttempt(attemptId: string, body: RawAttemptRequest): Promise<RawAttempt> {
  return request<RawAttempt>({
    data: rawAttemptRequestSchema.parse(body),
    method: 'POST',
    url: USER_URLS.RAW_ATTEMPT(attemptId)
  }).then(data => rawAttemptSchema.parse(data));
}

/**
 * 邀请码列表（新码在前）；服务端只存哈希，列表只给展示前缀不给明文。
 * @param signal 供 TanStack Query 取消旧请求
 * @returns 邀请码列表
 */
export function getInvites(signal?: AbortSignal): Promise<InviteSummary[]> {
  return request<InviteList>({ signal, url: USER_URLS.INVITES }).then(data => inviteListSchema.parse(data).items);
}

/**
 * 生成一个新邀请码；一码一人，注册时核销，明文只随本响应出现一次。
 * @returns 含一次性明文的新邀请码
 */
export function createInvite(): Promise<CreatedInvite> {
  return request<CreatedInvite>({ method: 'POST', url: USER_URLS.INVITES }).then(data => createdInviteSchema.parse(data));
}

/**
 * 管理端单用户数据导出：响应体是导出 JSON 本身而非统一信封，因此单独走 fetch，
 * 带 Bearer 与 Cookie、超时 30 秒；遇到 401 或 40100 时续签一次并重试。
 * @param userId 目标用户 id
 * @param reason 操作原因，随服务端审计落库；空白视为未填
 * @returns 已校验的导出对象
 * @throws ApiError 目标用户不存在、未授权、超时、网络失败或响应结构不合法
 */
export async function exportAdminUserData(userId: string, reason?: string): Promise<AccountExport> {
  const url = buildExportUrl(userId, reason);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ADMIN_EXPORT_TIMEOUT_MS);
  try {
    let response = await sendExportRequest(url, controller.signal);
    let attempt = await readExportAttempt(response);
    if (attempt.kind === 'expired' && (await renewAccessToken())) {
      response = await sendExportRequest(url, controller.signal);
      attempt = await readExportAttempt(response);
    }
    if (attempt.kind === 'ok') {
      const parsed = accountExportSchema.safeParse(attempt.body);
      if (!parsed.success) {
        throw new ApiError({ code: -1, message: '服务响应异常，请稍后重试', status: response.status });
      }
      return parsed.data;
    }
    throw createExportError(response.status, attempt.envelope);
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildExportUrl(userId: string, reason?: string): string {
  const trimmed = reason?.trim();
  const query = trimmed ? `?reason=${encodeURIComponent(trimmed)}` : '';
  return `${API_BASE_URL}${USER_URLS.EXPORT(userId)}${query}`;
}

async function sendExportRequest(url: string, signal: AbortSignal): Promise<Response> {
  const token = getAccessToken();
  try {
    return await fetch(url, {
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      signal
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw new ApiError({ code: -1, message: '导出超时，请重试', status: 0 });
    }
    throw new ApiError({ code: -1, message: '网络连接失败，请检查网络后重试', status: 0 });
  }
}

async function readExportAttempt(response: Response): Promise<ExportAttempt> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    if (!response.ok) {
      return { envelope: {}, kind: 'error' };
    }
    throw new ApiError({ code: -1, message: '服务响应异常，请稍后重试', status: response.status });
  }
  const envelope = toErrorEnvelope(body);
  if (!response.ok) {
    if (response.status === 401 || envelope.code === 40100) {
      return { envelope, kind: 'expired' };
    }
    return { envelope, kind: 'error' };
  }
  if (envelope.code === 40100) {
    return { envelope, kind: 'expired' };
  }
  return { body, kind: 'ok' };
}

function toErrorEnvelope(body: unknown): ExportErrorEnvelope {
  if (typeof body !== 'object' || body === null) {
    return {};
  }
  const record = body as { code?: unknown; message?: unknown };
  return {
    code: typeof record.code === 'number' ? record.code : undefined,
    message: typeof record.message === 'string' && record.message.trim() !== '' ? record.message : undefined
  };
}

function createExportError(status: number, envelope: ExportErrorEnvelope): ApiError {
  return new ApiError({
    code: envelope.code ?? status,
    message: envelope.message ?? '导出失败，请稍后重试',
    status
  });
}

function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('name' in error)) {
    return false;
  }
  return (error as { name?: unknown }).name === 'AbortError';
}
