import { showErrorMessage, showInfoMessage, showSuccessMessage } from '@/config';
import { getErrorMessage, relativeTimeLabel } from '@/features/admin-shared';
import { PageError } from '@/features/admin-shared/components';
import { type CreatedInvite, type InviteSummary, createInvite, getInvites } from '@/service/api/users';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Tag, Typography } from 'antd';
import { useState } from 'react';

import { copyTextToClipboard } from './helpers';
import { INVITES_QUERY_KEY, invalidateInviteCaches } from './query-cache';

/**
 * 按前缀合并新生成邀请码与历史列表：新码排前并按前缀去重，避免刷新前遗漏刚生成的码。
 * @param freshInvites 本次会话新生成的邀请码
 * @param serverInvites 服务端列表
 * @returns 展示用邀请码列表
 */
function mergeInvites(freshInvites: CreatedInvite[], serverInvites: InviteSummary[]): InviteSummary[] {
  const serverPrefixes = new Set(serverInvites.map(invite => invite.codePrefix));
  // 服务端列表已包含的码以服务端状态为准；尚未回显的新码放最前并用生成响应兜底
  const freshOnly = freshInvites
    .filter(fresh => !serverPrefixes.has(fresh.codePrefix))
    .map(fresh => ({
      codePrefix: fresh.codePrefix,
      createdAt: fresh.createdAt,
      used: false,
      usedBy: null
    }));
  return [...freshOnly, ...serverInvites];
}

/**
 * 顶部邀请码区：展示历史前缀与状态时间，生成新码后仅在内存保留本次明文供复制。
 */
export default function InviteSection() {
  const queryClient = useQueryClient();
  const [plaintextByPrefix, setPlaintextByPrefix] = useState<Record<string, string>>({});
  const [freshInvites, setFreshInvites] = useState<CreatedInvite[]>([]);

  const invitesQuery = useQuery({
    queryFn: ({ signal }) => getInvites(signal),
    queryKey: INVITES_QUERY_KEY,
    retry: false
  });

  const createInviteMutation = useMutation({
    mutationFn: () => createInvite(),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '生成失败'));
    },
    onSuccess: invite => {
      setPlaintextByPrefix(previous => ({ ...previous, [invite.codePrefix]: invite.code }));
      setFreshInvites(previous => [
        invite,
        ...previous.filter(item => item.codePrefix !== invite.codePrefix)
      ]);
      invalidateInviteCaches(queryClient);
      showSuccessMessage(`已生成邀请码 ${invite.code}`);
    }
  });

  const invites = mergeInvites(freshInvites, invitesQuery.data ?? []);

  /** 点击历史前缀只说明无法回取明文，新生成码则复制明文并如实反馈。 */
  async function handleInviteClick(invite: InviteSummary) {
    const code = plaintextByPrefix[invite.codePrefix];
    if (!code) {
      showInfoMessage('完整码仅在生成时展示一次，请重新生成');
      return;
    }
    const copied = await copyTextToClipboard(code);
    if (copied) {
      showSuccessMessage(`已复制邀请码 ${code}`);
      return;
    }
    showErrorMessage('复制失败，请手动抄写');
  }

  return (
    <div
      className="flex flex-wrap items-center gap-16px pb-16px"
      style={{ borderBottom: '1px solid var(--color-border, #e5e0d5)' }}
    >
      <div>
        <Typography.Text strong>邀请码</Typography.Text>
        <div>
          <Typography.Text className="font-mono text-[11px] text-tertiary">
            内测期间凭码注册，一码一人。
          </Typography.Text>
        </div>
      </div>
      <div className="flex flex-1 flex-wrap items-center justify-end gap-8px">
        {invitesQuery.isPending ? (
          <Typography.Text className="font-mono text-[11px] text-tertiary">
            正在载入邀请码…
          </Typography.Text>
        ) : null}
        {invitesQuery.isError ? (
          <PageError
            error={invitesQuery.error}
            onRetry={() => invitesQuery.refetch().catch(() => undefined)}
            title="邀请码加载失败"
          />
        ) : null}
        {!invitesQuery.isPending && !invitesQuery.isError && invites.length === 0 ? (
          <Typography.Text className="font-mono text-[11px] text-tertiary">暂无邀请码</Typography.Text>
        ) : null}
        {invites.map(invite => {
          const code = plaintextByPrefix[invite.codePrefix];
          return (
            <Button
              aria-label={code ? `复制邀请码 ${code}` : `邀请码 ${invite.codePrefix}`}
              autoInsertSpace={false}
              key={invite.codePrefix}
              onClick={() => {
                handleInviteClick(invite).catch(() => undefined);
              }}
              size="small"
              title={code ? '点击复制完整邀请码' : '完整码仅在生成时展示一次'}
            >
              <span className={invite.used ? 'line-through' : ''}>{code ?? invite.codePrefix}</span>
              <Tag color={invite.used ? 'default' : 'success'}>{invite.used ? '已用' : '未用'}</Tag>
              <span className="font-mono text-[10px] text-tertiary">
                {relativeTimeLabel(invite.createdAt)}
              </span>
              {code ? <span>复制</span> : null}
            </Button>
          );
        })}
      </div>
      <Button
        autoInsertSpace={false}
        disabled={createInviteMutation.isPending}
        loading={createInviteMutation.isPending}
        onClick={() => createInviteMutation.mutate()}
      >
        生成
      </Button>
    </div>
  );
}
