import { Card, Space, Tag, Typography } from 'antd';

import { PageError } from '@/features/admin-shared/components/page-error';
import type { LlmUsage } from '@/service/api/llm';

import { LoadingBlock } from './loading-block';
import { SCENE_LABELS, budgetStatusBadge } from './model-constants';

export interface UsageSectionProps {
  /** 用量视图数据。 */
  data: LlmUsage | undefined;
  /** 查询错误对象。 */
  error: unknown;
  /** 查询是否失败。 */
  isError: boolean;
  /** 查询是否首次加载中。 */
  isPending: boolean;
  /** 重新拉取用量。 */
  onRetry: () => void;
}

/**
 * 单格指标：标签 + 等宽数值。
 * @param props 指标标签与展示值
 */
function MetricCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-4px">
      <span className="text-12px text-secondary">{label}</span>
      <span className="font-mono text-20px">{value}</span>
    </div>
  );
}

/**
 * 用量区块内容：按加载/错误/数据状态切换，错误只影响本区块。
 * @param props 查询状态与重试回调
 */
function UsageSectionBody({ data, error, isError, isPending, onRetry }: UsageSectionProps) {
  if (isPending) {
    return <LoadingBlock label="用量加载中…" />;
  }
  if (isError || !data) {
    return (
      <PageError
        error={error}
        onRetry={onRetry}
        title="用量视图加载失败，其余配置不受影响。"
      />
    );
  }
  const badge = budgetStatusBadge(data.status);
  const scenes = Object.entries(data.byScene);
  return (
    <>
      <div className="flex flex-wrap gap-x-48px gap-y-16px">
        <MetricCell
          label="本月已用（元）"
          value={String(data.spentCny)}
        />
        <MetricCell
          label="预算（元）"
          value={data.budgetCny === null ? '—' : String(data.budgetCny)}
        />
        <MetricCell
          label="已用百分比"
          value={data.percent === null ? '—' : `${data.percent}%`}
        />
        <MetricCell
          label="口径月份（UTC）"
          value={data.monthUtc}
        />
      </div>

      <Space
        className="mt-16px"
        wrap
      >
        <Tag color={badge.color}>{badge.label}</Tag>
        {data.status === 'EXCEEDED' ? (
          <span className="text-12px text-secondary">
            答疑拒新调用（40306），复核/申诉初裁走降级路径；调整预算后自动恢复。
          </span>
        ) : null}
      </Space>

      {scenes.length === 0 ? (
        <Typography.Paragraph className="mt-16px mb-0! text-12px text-tertiary">
          本月暂无调用
        </Typography.Paragraph>
      ) : (
        <div className="mt-16px flex flex-col gap-8px">
          {scenes.map(([scene, item]) => (
            <div
              className="flex flex-wrap items-baseline justify-between gap-8px"
              key={scene}
            >
              <span className="text-13px">{SCENE_LABELS[scene] ?? scene}</span>
              <span className="font-mono text-11px text-secondary">
                {item.calls} 次 · {item.tokens} tokens · 成本 {item.costMicroCny / 1_000_000} 元
              </span>
            </div>
          ))}
        </div>
      )}

      <Typography.Paragraph className="mt-12px mb-0! font-mono text-11px text-tertiary">
        成本为估算口径（定价 × token，ROUND_HALF_UP）；未定价模型的调用不计入预算（成本列如实为空）。
      </Typography.Paragraph>
    </>
  );
}

/**
 * 本月用量区块：指标、护栏状态、分场景小计；失败时仅本区块降级。
 * @param props 查询状态与重试回调
 */
export function UsageSection(props: UsageSectionProps) {
  return (
    <Card
      extra={<Tag>UTC 自然月</Tag>}
      title="本月用量"
    >
      <UsageSectionBody {...props} />
    </Card>
  );
}
