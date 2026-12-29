import { actionLabel, relativeDayLabel } from '@/features/admin-shared';
import { PageError } from '@/features/admin-shared/components';
import { AUDIT_LOG_QUERY_KEY, fetchAuditLogs } from '@/service/api/audit-logs';
import { useQuery } from '@tanstack/react-query';
import { Typography } from 'antd';
import type { ReactNode } from 'react';

/**
 * 最近审计区：按用户名检索最近 5 条审计并展示动作中文名与原因，独立加载/错误/空态。
 * @param props.username 目标用户名
 */
export default function AuditSection({ username }: { username: string }) {
  const auditParams = { keyword: username, page: 1, size: 5 };
  const auditQuery = useQuery({
    queryFn: ({ signal }) => fetchAuditLogs(auditParams, signal),
    queryKey: [...AUDIT_LOG_QUERY_KEY, auditParams],
    retry: false
  });

  let content: ReactNode = null;
  if (auditQuery.isPending) {
    content = (
      <Typography.Text className="font-mono text-[11px] text-tertiary">
        正在载入审计记录…
      </Typography.Text>
    );
  } else if (auditQuery.isError) {
    content = (
      <PageError
        error={auditQuery.error}
        onRetry={() => auditQuery.refetch().catch(() => undefined)}
        title="审计记录加载失败"
      />
    );
  } else if (auditQuery.data) {
    const items = auditQuery.data.items;
    content =
      items.length > 0 ? (
        <ul className="m-0 list-none p-0">
          {items.map(log => (
            <li
              key={log.id}
              className="flex items-center justify-between gap-12px py-6px"
              style={{ borderBottom: '1px solid var(--color-border, #e5e0d5)' }}
            >
              <span className="min-w-0 truncate text-12px">
                {actionLabel(log.action)}
                {log.reason ? ` · ${log.reason}` : ''}
              </span>
              <span className="flex-none font-mono text-[10px] text-tertiary">
                {relativeDayLabel(log.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Typography.Text className="font-mono text-[11px] text-tertiary">
          暂无相关记录
        </Typography.Text>
      );
  }

  return (
    <section className="mt-24px">
      <Typography.Title
        className="mb-8px! mt-0!"
        level={5}
      >
        最近审计
      </Typography.Title>
      {content}
    </section>
  );
}
