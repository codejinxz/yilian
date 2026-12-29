import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { showInfoMessage, showSuccessMessage } from '@/config';
import { PageError } from '@/features/admin-shared/components/page-error';
import { ReasonDialog } from '@/features/admin-shared/components/reason-dialog';
import { getErrorMessage } from '@/features/admin-shared/error';
import { formatDateTime, relativeTimeLabel } from '@/features/admin-shared/format';
import {
  type OpsRateLimit,
  type OpsSession,
  getOpsRateLimits,
  getOpsSessions,
  revokeOpsSession
} from '@/service/api';

/** 吊销原因预设；自定义走 ReasonDialog 末尾的「其他」。 */
const REVOKE_REASONS = ['设备丢失', '异常登录'] as const;

/** 备份演示数据；备份/恢复演练端点未开放，保留内联演示示例。 */
const BACKUPS = [
  { at: '今天 02:00', size: '18.4 MB', status: '成功' },
  { at: '昨天 02:00', size: '18.1 MB', status: '成功' },
  { at: '10-21 02:00', size: '17.9 MB', status: '成功' }
];

/** 判分版本演示数据；与「改判写新记录」的 append-only 约定配套。 */
const GRADING_VERSIONS = [
  { key: 'normalizer', note: '全半角 + 弯引号 + 去标点', version: 'v2' },
  { key: 'rubric', note: '五维 100 分', version: 'v3' },
  { key: 'prompt', note: '整句翻译批改', version: 'v5' },
  { key: 'engine', note: '本地规则 + 模型', version: 'v1' }
];

const DEFAULT_PAGE_SIZE = 10;

interface RevokeTarget {
  sessionId: string;
  username: string | null;
}

/**
 * 运维页：会话分页与吊销、限流计数投影、备份恢复与判分版本演示。
 * 会话与限流走真实端点；备份与判分版本尚无专属端点，保留明确标注的静态演示区。
 */
export default function OpsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(DEFAULT_PAGE_SIZE);
  const [drillMessage, setDrillMessage] = useState('');
  const [revoking, setRevoking] = useState<RevokeTarget | null>(null);

  const sessionsQuery = useQuery({
    queryFn: ({ signal }) => getOpsSessions({ page, size }, signal),
    queryKey: ['admin', 'ops-sessions', { page, size }],
    retry: false
  });

  const rateLimitsQuery = useQuery({
    queryFn: ({ signal }) => getOpsRateLimits(signal),
    queryKey: ['admin', 'ops-rate-limits'],
    retry: false,
    staleTime: 15_000
  });

  const revokeMutation = useMutation({
    mutationFn: ({ reason, sessionId }: { reason: string; sessionId: string }) =>
      revokeOpsSession(sessionId, { reason }),
    onSuccess: (_data, variables) => {
      setRevoking(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'ops-sessions'] }).catch(() => undefined);
      showSuccessMessage(`已吊销会话 ${variables.sessionId.slice(0, 8)}`);
    }
  });

  function openRevoke(session: OpsSession) {
    revokeMutation.reset();
    setRevoking({ sessionId: session.sessionId, username: session.username });
  }

  function closeRevoke() {
    if (revokeMutation.isPending) {
      return;
    }
    setRevoking(null);
    revokeMutation.reset();
  }

  function runRecoveryDrill() {
    setDrillMessage('演练完成：隔离恢复 1h42m，核心表校验和一致，登录与判分均通过。');
    showInfoMessage('恢复演练通过（演示）');
  }

  const sessionColumns: ColumnsType<OpsSession> = [
    {
      dataIndex: 'username',
      key: 'username',
      render: (value: string | null) => value ?? '未知用户',
      title: '用户'
    },
    {
      dataIndex: 'sessionDigest',
      key: 'sessionDigest',
      render: (value: string, record) => (
        <span
          className="font-mono"
          title={record.sessionId}
        >
          {value}
        </span>
      ),
      title: '凭据摘要',
      width: 160
    },
    {
      dataIndex: 'ip',
      key: 'ip',
      render: (value: string | null) => <span className="font-mono">{value ?? '—'}</span>,
      title: 'IP',
      width: 150
    },
    {
      key: 'state',
      render: () => <Tag color="success">活跃</Tag>,
      title: '状态',
      width: 90
    },
    {
      key: 'time',
      render: (_, record) => (
        <div className="flex flex-col gap-2px text-12px">
          <span>最近访问 {relativeTimeLabel(record.lastAccessedAt)}</span>
          <span className="font-mono text-10px text-tertiary">
            创建 {formatDateTime(record.createdAt)}
          </span>
          <span className="font-mono text-10px text-tertiary">
            最近 {formatDateTime(record.lastAccessedAt)}
          </span>
        </div>
      ),
      title: '时间',
      width: 190
    },
    {
      key: 'actions',
      render: (_, record) => (
        <Button
          onClick={() => openRevoke(record)}
          size="small"
          type="link"
        >
          吊销
        </Button>
      ),
      title: '操作',
      width: 80
    }
  ];

  const rateLimitColumns: ColumnsType<OpsRateLimit> = [
    {
      dataIndex: 'dimension',
      key: 'dimension',
      render: (value: OpsRateLimit['dimension']) => (value === 'ip' ? 'IP' : '账号'),
      title: '维度',
      width: 80
    },
    { dataIndex: 'scene', key: 'scene', title: '场景', width: 130 },
    {
      dataIndex: 'target',
      key: 'target',
      render: (value: string) => <span className="font-mono">{value}</span>,
      title: '对象'
    },
    { dataIndex: 'count', key: 'count', title: '计数', width: 80 },
    {
      dataIndex: 'windowSeconds',
      key: 'windowSeconds',
      render: (value: number | null) => (value === null ? '—' : `约 ${value} 秒`),
      title: '窗口',
      width: 110
    }
  ];

  let sessionsContent: ReactNode;
  if (sessionsQuery.isPending) {
    sessionsContent = (
      <div className="flex items-center gap-8px py-16px">
        <Spin size="small" />
        <Typography.Text className="text-secondary">正在载入会话…</Typography.Text>
      </div>
    );
  } else if (sessionsQuery.isError) {
    sessionsContent = (
      <PageError
        error={sessionsQuery.error}
        onRetry={() => sessionsQuery.refetch().catch(() => undefined)}
        title="会话列表加载失败"
      />
    );
  } else {
    sessionsContent = (
      <Table<OpsSession>
        columns={sessionColumns}
        dataSource={sessionsQuery.data.items}
        locale={{ emptyText: '没有活跃会话。' }}
        pagination={{
          current: sessionsQuery.data.page,
          onChange: (nextPage, nextSize) => {
            if (nextSize !== undefined && nextSize !== sessionsQuery.data.size) {
              setSize(nextSize);
              setPage(1);
              return;
            }
            setPage(nextPage);
          },
          onShowSizeChange: (_, nextSize) => {
            setSize(nextSize);
            setPage(1);
          },
          pageSize: sessionsQuery.data.size,
          showSizeChanger: true,
          showTotal: total => `共 ${total} 条`,
          total: sessionsQuery.data.total
        }}
        rowKey="sessionId"
        scroll={{ x: 960 }}
        size="middle"
      />
    );
  }

  let rateLimitsContent: ReactNode;
  if (rateLimitsQuery.isPending) {
    rateLimitsContent = (
      <div className="flex items-center gap-8px py-16px">
        <Spin size="small" />
        <Typography.Text className="text-secondary">正在载入限流计数…</Typography.Text>
      </div>
    );
  } else if (rateLimitsQuery.isError) {
    rateLimitsContent = (
      <PageError
        error={rateLimitsQuery.error}
        onRetry={() => rateLimitsQuery.refetch().catch(() => undefined)}
        title="限流统计加载失败"
      />
    );
  } else if (rateLimitsQuery.data.degraded) {
    rateLimitsContent = (
      <Alert
        role="status"
        showIcon
        title={rateLimitsQuery.data.hint ?? 'Redis 不可用，限流计数暂不可见。'}
        type="warning"
      />
    );
  } else {
    rateLimitsContent = (
      <Table<OpsRateLimit>
        columns={rateLimitColumns}
        dataSource={rateLimitsQuery.data.items}
        locale={{ emptyText: '当前窗口内没有限流计数记录。' }}
        pagination={false}
        rowKey={item => `${item.dimension}:${item.scene}:${item.target}`}
        size="small"
      />
    );
  }

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title className="mt-0!" level={4}>
        运维
      </Typography.Title>

      <Card title="会话">
        <Typography.Paragraph className="mt-0! text-12px text-secondary">
          refresh 会话列表；sessionId 为会话行主键，凭据只出摘要。改密或停用会吊销该用户全部会话。
        </Typography.Paragraph>
        {sessionsContent}
      </Card>

      <Card title="限流">
        <Typography.Paragraph className="mt-0! text-12px text-secondary">
          Redis 滑动窗口计数投影（计数/窗口为 TTL 近似）；阈值由服务端限流配置决定，不随计数展示。
        </Typography.Paragraph>
        {rateLimitsContent}
      </Card>

      <Card
        extra={<Tag>演示</Tag>}
        title="备份与恢复"
      >
        <Typography.Paragraph className="mt-0! text-12px text-secondary">
          以下为演示示例数据（备份列表与演练尚未接真实端点）。
        </Typography.Paragraph>
        <Table
          columns={[
            { dataIndex: 'at', key: 'at', title: '时间', width: 130 },
            {
              key: 'detail',
              render: (_, backup: (typeof BACKUPS)[number]) =>
                `${backup.size} · mysqldump --single-transaction`,
              title: '大小与方式'
            },
            {
              dataIndex: 'status',
              key: 'status',
              render: (value: string) => <Tag color="success">{value}</Tag>,
              title: '状态',
              width: 80
            }
          ]}
          dataSource={BACKUPS}
          pagination={false}
          rowKey="at"
          size="small"
        />
        {drillMessage ? (
          <span
            className="mt-12px block font-mono text-12px text-secondary"
            role="status"
          >
            {drillMessage}
          </span>
        ) : null}
        <Button
          className="mt-12px"
          onClick={runRecoveryDrill}
          type="default"
        >
          跑一次恢复演练
        </Button>
      </Card>

      <Card
        extra={<Tag>演示</Tag>}
        title="判分版本"
      >
        <Typography.Paragraph className="mt-0! text-12px text-secondary">
          以下为演示示例数据（版本列表接口未开放）；每条答题记录都绑定这些版本，改判写新记录不覆盖旧分。
        </Typography.Paragraph>
        <Table
          columns={[
            {
              key: 'version',
              render: (_, item: (typeof GRADING_VERSIONS)[number]) => `${item.key} ${item.version}`,
              title: '版本'
            },
            { dataIndex: 'note', key: 'note', title: '说明' }
          ]}
          dataSource={GRADING_VERSIONS}
          pagination={false}
          rowKey="key"
          size="small"
        />
      </Card>

      <ReasonDialog
        busy={revokeMutation.isPending}
        description={
          revoking
            ? `将吊销 ${revoking.username ?? '该用户'} 的会话，旧 Cookie 立即 401，用户需重新登录。`
            : ''
        }
        onCancel={closeRevoke}
        onConfirm={reason => {
          if (!revoking) {
            return;
          }
          const trimmed = reason.trim();
          if (trimmed === '') {
            return;
          }
          revokeMutation.mutate({ reason: trimmed, sessionId: revoking.sessionId });
        }}
        open={revoking !== null}
        options={REVOKE_REASONS}
        title="吊销会话"
      />

      {revokeMutation.isError && revoking ? (
        <Alert
          description={getErrorMessage(revokeMutation.error, '吊销失败，请重试')}
          showIcon
          style={{
            left: '50%',
            maxWidth: 480,
            position: 'fixed',
            top: 16,
            transform: 'translateX(-50%)',
            width: '90vw',
            zIndex: 1100
          }}
          title="吊销失败"
          type="error"
        />
      ) : null}
    </div>
  );
}
