import { relativeDayLabel } from '@/features/admin-shared';
import { PageError } from '@/features/admin-shared/components';
import { type UserAttemptSummary, getUserAttempts } from '@/service/api/users';
import { useQuery } from '@tanstack/react-query';
import { Button, Typography } from 'antd';
import type { ReactNode } from 'react';

import HeatGrid from './heat-grid';

/**
 * 练习指标四项：累计答题、正确率、连续天数与近 30 天活跃。
 * @param metrics 练习汇总指标
 * @returns 指标项列表
 */
function metricItems(metrics: UserAttemptSummary['metrics']): Array<{ label: string; value: string }> {
  const accuracy = metrics.avgScore === null ? '—' : `${metrics.avgScore}%`;
  return [
    { label: '累计答题', value: String(metrics.totalAttempts) },
    { label: '正确率', value: accuracy },
    { label: '连续', value: `${metrics.streakDays} 天` },
    { label: '近 30 天活跃', value: `${metrics.activeDays30} 天` }
  ];
}

/**
 * 单条练习的次要信息：模式、得分与相对日期。
 * @param record 练习记录
 * @returns 可展示的说明文本
 */
function attemptMeta(record: UserAttemptSummary['items'][number]): string {
  const modeLabel = record.mode === 'FREE' ? '整句' : '填空';
  const scoreLabel = record.score === null ? '已看答案' : `${record.score} 分`;
  return `${modeLabel} · ${scoreLabel} · ${relativeDayLabel(record.createdAt)}`;
}

interface AttemptsContentProps {
  data: UserAttemptSummary;
  onViewRaw: (attempt: UserAttemptSummary['items'][number]) => void;
  rawPending: boolean;
}

/**
 * 练习汇总内容：指标、热力格与最近练习列表。
 * @param props 练习汇总、查看原文回调与提交中状态
 */
function AttemptsContent({ data, onViewRaw, rawPending }: AttemptsContentProps) {
  const hasItems = data.items.length > 0;
  return (
    <>
      <div
        className="grid grid-cols-2 gap-12px py-12px"
        style={{
          borderBottom: '1px solid var(--color-border, #e5e0d5)',
          borderTop: '1px solid var(--color-border, #e5e0d5)'
        }}
      >
        {metricItems(data.metrics).map(item => (
          <div key={item.label}>
            <div className="font-serif text-2xl">{item.value}</div>
            <div className="font-mono text-[10px] text-tertiary">{item.label}</div>
          </div>
        ))}
      </div>
      <Typography.Title
        className="mb-8px! mt-16px!"
        level={5}
      >
        近 30 天
      </Typography.Title>
      <HeatGrid values={data.heat} />
      <Typography.Title
        className="mb-8px! mt-16px!"
        level={5}
      >
        最近练习
      </Typography.Title>
      {hasItems ? (
        data.items.map(record => (
          <div
            key={record.attemptId}
            className="flex items-baseline justify-between gap-12px py-8px"
            style={{ borderBottom: '1px solid var(--color-border, #e5e0d5)' }}
          >
            <div className="min-w-0">
              <Typography.Paragraph
                className="mb-0! font-serif"
                ellipsis={{ rows: 1 }}
              >
                {record.zh}
              </Typography.Paragraph>
              <Typography.Text className="font-mono text-[10px] text-tertiary">
                {attemptMeta(record)}
              </Typography.Text>
            </div>
            <Button
              disabled={rawPending}
              onClick={() => onViewRaw(record)}
              size="small"
              type="link"
            >
              查看作答
            </Button>
          </div>
        ))
      ) : (
        <Typography.Text className="font-mono text-[11px] text-tertiary">
          这个用户还没有练习记录。
        </Typography.Text>
      )}
    </>
  );
}

export interface AttemptsSectionProps {
  /** 打开查看作答原文的原因弹窗。 */
  onViewRaw: (attempt: UserAttemptSummary['items'][number]) => void;
  /** 原文请求是否进行中。 */
  rawPending: boolean;
  /** 目标用户 id。 */
  userId: string;
}

/**
 * 抽屉练习记录区：独立加载、错误重试与空态的练习指标、热力与最近练习。
 * @param props 用户 id 与查看原文回调
 */
export default function AttemptsSection({ onViewRaw, rawPending, userId }: AttemptsSectionProps) {
  const attemptsQuery = useQuery({
    queryFn: ({ signal }) => getUserAttempts(userId, signal),
    queryKey: ['admin', 'users', 'attempts', userId],
    retry: false
  });

  let content: ReactNode = null;
  if (attemptsQuery.isPending) {
    content = (
      <Typography.Text className="font-mono text-[11px] text-tertiary">
        正在载入练习记录…
      </Typography.Text>
    );
  } else if (attemptsQuery.isError) {
    content = (
      <PageError
        error={attemptsQuery.error}
        onRetry={() => attemptsQuery.refetch().catch(() => undefined)}
        title="练习记录加载失败"
      />
    );
  } else if (attemptsQuery.data) {
    content = (
      <AttemptsContent
        data={attemptsQuery.data}
        onViewRaw={onViewRaw}
        rawPending={rawPending}
      />
    );
  }

  return (
    <section className="mt-24px">
      <Typography.Title
        className="mb-8px! mt-0!"
        level={5}
      >
        练习记录
      </Typography.Title>
      {content}
    </section>
  );
}
