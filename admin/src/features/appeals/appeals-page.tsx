import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';

import { showSuccessMessage } from '@/config';
import { PageError } from '@/features/admin-shared/components/page-error';
import { ReasonDialog } from '@/features/admin-shared/components/reason-dialog';
import { getErrorMessage } from '@/features/admin-shared/error';
import { formatDateTime, relativeTimeLabel } from '@/features/admin-shared/format';
import { type AdminAppeal, decideAdminAppeal, getAdminAppeals } from '@/service/api';

const STATUS_FILTER_OPTIONS = [
  { label: '全部状态', value: 'all' },
  { label: '待终审', value: 'PENDING' },
  { label: '已通过', value: 'ACCEPTED' },
  { label: '已驳回', value: 'REJECTED' }
];

const KIND_FILTER_OPTIONS = [
  { label: '全部类型', value: 'all' },
  { label: '申诉（我觉得也对）', value: 'APPEAL' },
  { label: '不认同（排除）', value: 'DISPUTE' }
];

const STATUS_LABELS: Record<string, { color: 'default' | 'error' | 'success' | 'warning'; label: string }> = {
  ACCEPTED: { color: 'success', label: '已通过' },
  PENDING: { color: 'warning', label: '待终审' },
  REJECTED: { color: 'error', label: '已驳回' },
  WITHDRAWN: { color: 'default', label: '已撤回' }
};

const KIND_LABELS: Record<string, string> = {
  APPEAL: '申诉',
  DISPUTE: '不认同'
};

const VERDICT_LABELS: Record<string, string> = {
  OPPOSE: '反对',
  SUPPORT: '支持',
  UNCERTAIN: '不确定',
  UNAVAILABLE: '初裁不可用'
};

/** 终审理由预设按结论分化；ReasonDialog 自带「其他」自定义项，理由必填。 */
const DECIDE_PRESETS = {
  ACCEPTED: ['写法与规范答案语义等价'],
  REJECTED: ['与参考语义不符', '引入新的语言错误']
} as const;

const DEFAULT_PAGE_SIZE = 10;

type DecideTarget = 'ACCEPTED' | 'REJECTED';

interface DecidingState {
  id: string;
  target: DecideTarget;
}

/**
 * 解析 AI 初裁结论标签；UNAVAILABLE 与 null 都表示无有效 AI 意见。
 * @param decisionVerdict 服务端投影的初裁结论
 * @returns 可展示的结论标签或 null
 */
function validVerdictLabel(decisionVerdict: string | null): string | null {
  if (!decisionVerdict) {
    return null;
  }
  const label = VERDICT_LABELS[decisionVerdict] ?? decisionVerdict;
  return label === '初裁不可用' ? null : label;
}

/**
 * AI 意见列三态：有效初裁意见 / 初裁暂不可用 / 终审理由（或终审后无理由占位）。
 * 按旧页语义以 decidedBy 区分来源：LLM=初裁成功，ADMIN=人工终审，其余 PENDING 走不可用占位。
 * @param appeal 申诉行
 * @returns 可渲染的意见内容
 */
function OpinionCell({ appeal }: { appeal: AdminAppeal }) {
  const verdictLabel = validVerdictLabel(appeal.decisionVerdict);

  if (appeal.decidedBy === 'LLM' && verdictLabel) {
    const tooltip =
      [appeal.decisionReason, appeal.modelSnapshot ? `初裁模型：${appeal.modelSnapshot}` : null]
        .filter(Boolean)
        .join(' · ') || undefined;
    return (
      <div className="flex flex-col gap-2px">
        <span title={tooltip}>
          AI 意见：{verdictLabel}
          {appeal.decisionReason ? ` · ${appeal.decisionReason}` : ''}
          {appeal.status === 'PENDING' ? ' · 等待人工终审' : ''}
        </span>
        {appeal.modelSnapshot ? (
          <span className="font-mono text-10px text-tertiary">初裁模型：{appeal.modelSnapshot}</span>
        ) : null}
      </div>
    );
  }

  if (appeal.decidedBy === 'ADMIN') {
    return <span>终审理由：{appeal.decisionReason ?? '—'}</span>;
  }

  if (appeal.status === 'PENDING') {
    return <span className="text-secondary">AI 初裁暂不可用 · 等待人工终审</span>;
  }

  if (appeal.decisionReason) {
    return <span>终审理由：{appeal.decisionReason}</span>;
  }

  return <span>—</span>;
}

/**
 * 申诉页：LLM 初裁之后的人工终审关口。
 * 列表展示状态、题目、槽位、用户提议与理由、AI 意见三态；仅 PENDING 可裁决，
 * 终审必填理由并写审计；已终审行只读。
 */
export default function AppealsPage() {
  const [status, setStatus] = useState('all');
  const [kind, setKind] = useState('all');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(DEFAULT_PAGE_SIZE);
  const [deciding, setDeciding] = useState<DecidingState | null>(null);
  const queryClient = useQueryClient();

  const appealsQuery = useQuery({
    queryFn: ({ signal }) =>
      getAdminAppeals(
        {
          ...(kind === 'all' ? {} : { kind: kind as AdminAppeal['kind'] }),
          page,
          size,
          ...(status === 'all' ? {} : { status: status as AdminAppeal['status'] })
        },
        signal
      ),
    queryKey: ['admin', 'appeals', { kind, page, size, status }],
    retry: false
  });

  const decide = useMutation({
    mutationFn: (input: { id: string; reason: string; target: DecideTarget }) =>
      decideAdminAppeal(input.id, { reason: input.reason, status: input.target }),
    onSuccess: updated => {
      setDeciding(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'appeals'] }).catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] }).catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ['overview'] }).catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] }).catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] }).catch(() => undefined);
      showSuccessMessage(
        updated.status === 'ACCEPTED'
          ? '申诉已通过：该写法加入可接受答案'
          : '申诉已驳回：题目与判分不变'
      );
    }
  });

  function openDecide(id: string, target: DecideTarget) {
    decide.reset();
    setDeciding({ id, target });
  }

  function closeDecide() {
    if (decide.isPending) {
      return;
    }
    setDeciding(null);
    decide.reset();
  }

  const columns: ColumnsType<AdminAppeal> = [
    {
      key: 'sentence',
      render: (_, appeal) => (
        <div className="flex flex-col gap-2px">
          <Typography.Text strong>{appeal.sentenceZh ?? appeal.sentenceId}</Typography.Text>
          {appeal.sentenceZh ? (
            <span className="font-mono text-10px text-tertiary">{appeal.sentenceId}</span>
          ) : null}
        </div>
      ),
      title: '题目'
    },
    {
      key: 'user',
      render: (_, appeal) => (
        <div className="flex flex-col gap-2px">
          <span>{appeal.username ?? '未知用户'}</span>
          <Space size={4}>
            <Tag>{KIND_LABELS[appeal.kind] ?? appeal.kind}</Tag>
            <span className="font-mono text-11px text-secondary">槽位 {appeal.chunkIndex}</span>
          </Space>
          <span className="font-mono text-10px text-tertiary">{appeal.annotationKey}</span>
        </div>
      ),
      title: '用户 / 类型',
      width: 190
    },
    {
      key: 'claim',
      render: (_, appeal) => (
        <div className="flex flex-col gap-2px text-12px">
          <span>提议：{appeal.proposedAnswer ?? '—'}</span>
          <span>理由：{appeal.reason ?? '—'}</span>
        </div>
      ),
      title: '用户主张'
    },
    {
      key: 'opinion',
      render: (_, appeal) => (
        <div className="text-12px">
          <OpinionCell appeal={appeal} />
        </div>
      ),
      title: 'AI 初裁 / 终审'
    },
    {
      key: 'status',
      render: (_, appeal) => {
        const info = STATUS_LABELS[appeal.status] ?? {
          color: 'default' as const,
          label: appeal.status
        };
        return <Tag color={info.color}>{info.label}</Tag>;
      },
      title: '状态',
      width: 100
    },
    {
      key: 'createdAt',
      render: (_, appeal) => (
        <div className="flex flex-col gap-2px">
          <span>{relativeTimeLabel(appeal.createdAt)}</span>
          <span className="font-mono text-10px text-tertiary">
            {formatDateTime(appeal.createdAt)}
          </span>
        </div>
      ),
      title: '时间',
      width: 150
    },
    {
      key: 'actions',
      render: (_, appeal) =>
        appeal.status === 'PENDING' ? (
          <Space size={4}>
            <Button
              onClick={() => openDecide(appeal.id, 'ACCEPTED')}
              size="small"
              type="link"
            >
              通过
            </Button>
            <Button
              onClick={() => openDecide(appeal.id, 'REJECTED')}
              size="small"
              type="link"
            >
              驳回
            </Button>
          </Space>
        ) : (
          <span className="font-mono text-11px text-tertiary">已终审</span>
        ),
      title: '操作',
      width: 140
    }
  ];

  const presetOptions = deciding ? DECIDE_PRESETS[deciding.target] : DECIDE_PRESETS.ACCEPTED;

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title className="mt-0!" level={4}>
        申诉
      </Typography.Title>

      <Space
        className="flex-wrap"
        wrap
      >
        <Select
          aria-label="状态筛选"
          onChange={value => {
            setStatus(value);
            setPage(1);
          }}
          options={STATUS_FILTER_OPTIONS}
          style={{ width: 140 }}
          value={status}
        />
        <Select
          aria-label="类型筛选"
          onChange={value => {
            setKind(value);
            setPage(1);
          }}
          options={KIND_FILTER_OPTIONS}
          style={{ width: 190 }}
          value={kind}
        />
      </Space>

      {appealsQuery.isError ? (
        <PageError
          error={appealsQuery.error}
          onRetry={() => appealsQuery.refetch().catch(() => undefined)}
          title="申诉列表加载失败"
        />
      ) : (
        <Table<AdminAppeal>
          columns={columns}
          dataSource={appealsQuery.data?.items ?? []}
          loading={appealsQuery.isPending || appealsQuery.isFetching}
          locale={{ emptyText: '没有待处理的申诉。' }}
          pagination={{
            current: appealsQuery.data?.page ?? page,
            onChange: (nextPage, nextSize) => {
              if (nextSize !== undefined && nextSize !== (appealsQuery.data?.size ?? size)) {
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
            pageSize: appealsQuery.data?.size ?? size,
            showSizeChanger: true,
            showTotal: total => `共 ${total} 条`,
            total: appealsQuery.data?.total ?? 0
          }}
          rowKey="id"
          scroll={{ x: 1200 }}
          size="middle"
        />
      )}

      <Typography.Paragraph className="mb-0! text-12px text-tertiary">
        AI 意见仅供参考，终审才改状态；通过后该写法作为可接受答案参与判分（不改题目原文），
        驳回不回写题目。每次终审写审计日志。
      </Typography.Paragraph>

      <ReasonDialog
        busy={decide.isPending}
        description={
          deciding?.target === 'ACCEPTED'
            ? '通过后该写法进入判分 overlay（不改题目原文）。请填写终审理由（必填，写审计）。'
            : '驳回不修改题目与判分。请填写终审理由（必填，写审计）。'
        }
        onCancel={closeDecide}
        onConfirm={reason => {
          if (!deciding) {
            return;
          }
          const trimmed = reason.trim();
          if (trimmed === '' || trimmed.length > 500) {
            return;
          }
          decide.mutate({ id: deciding.id, reason: trimmed, target: deciding.target });
        }}
        open={deciding !== null}
        options={presetOptions}
        title={deciding?.target === 'ACCEPTED' ? '通过申诉' : '驳回申诉'}
      />

      {decide.isError && deciding ? (
        <Alert
          description={getErrorMessage(decide.error, '终审失败，请重试')}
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
          title="终审失败"
          type="error"
        />
      ) : null}
    </div>
  );
}
