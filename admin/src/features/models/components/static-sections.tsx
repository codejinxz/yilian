import { Card, Tag, Typography } from 'antd';

import type { LlmConfig, LlmProvider } from '@/service/api/llm';

import { M3_FEATURES, M3_ROUTES, askLinkageLabel } from './model-constants';

export interface AiFeatureSectionProps {
  /** 当前激活的目录条目。 */
  activeProvider: LlmProvider | null;
  /** 生效配置视图。 */
  config: LlmConfig;
}

/**
 * AI 功能清单（含规划占位展示）：题目答疑的状态按当前配置与激活 provider 联动。
 * @param props 配置与激活 provider
 */
export function AiFeatureSection({ activeProvider, config }: AiFeatureSectionProps) {
  const askOpen = config.enabled && config.credentialsComplete;
  return (
    <Card title="AI 功能清单">
      <Typography.Paragraph className="mt-0! mb-8px! text-12px text-secondary">
        以下为功能规划占位展示，不发起接口请求；题目答疑的实际开放状态以「答疑 LLM」卡为准。
      </Typography.Paragraph>
      <div className="flex flex-col gap-8px">
        <div className="flex flex-wrap items-center justify-between gap-8px">
          <div className="flex min-w-0 flex-1 flex-col gap-2px">
            <span className="text-13px">题目答疑</span>
            <span className="text-12px text-tertiary">
              {activeProvider
                ? `练习页批注栏「问一问」；数据源：${activeProvider.name}（${activeProvider.protocol}）`
                : '练习页批注栏「问一问」；未开放时入口自动隐藏（40304/40400）'}
            </span>
          </div>
          <Tag color={askOpen ? 'success' : 'default'}>
            {askLinkageLabel(config.enabled, config.credentialsComplete)}
          </Tag>
        </div>
        {M3_FEATURES.map(feature => (
          <div
            className="flex flex-wrap items-center justify-between gap-8px"
            key={feature.id}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-2px">
              <span className="text-13px">{feature.name}</span>
              <span className="text-12px text-tertiary">{feature.meta}</span>
            </div>
            <Tag>规划中</Tag>
          </div>
        ))}
      </div>
    </Card>
  );
}

/**
 * 任务路由原型占位区：只做只读展示，不发起接口请求。
 */
export function TaskRoutingSection() {
  return (
    <Card
      extra={<Tag>规划中</Tag>}
      title="任务路由"
    >
      <div className="flex flex-col gap-8px">
        {M3_ROUTES.map(route => (
          <div
            className="flex flex-wrap items-center justify-between gap-8px"
            key={route.task}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-2px">
              <span className="text-13px">{route.task}</span>
              <span className="text-12px text-tertiary">{route.note}</span>
            </div>
            <Tag color={route.model === 'local-rules' ? 'success' : 'default'}>
              {route.model === 'local-rules' ? '本地' : '模型'}
            </Tag>
            <span className="font-mono text-11px text-tertiary">{route.model}</span>
          </div>
        ))}
      </div>
      <Typography.Paragraph className="mt-12px mb-0! font-mono text-11px text-tertiary">
        各任务走本地规则还是模型、走哪个模型——该能力规划中，当前批改一律本地判定。以上为原型占位展示，不发起接口请求。
      </Typography.Paragraph>
    </Card>
  );
}
