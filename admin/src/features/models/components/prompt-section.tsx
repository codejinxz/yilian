import { Button, Card, Empty, Tag, Typography } from 'antd';

import { PageError } from '@/features/admin-shared/components/page-error';
import type { PromptVersion, PromptVersionPage } from '@/service/api/llm';

import { LoadingBlock } from './loading-block';
import { PROMPT_NAME_LABELS } from './model-constants';

export interface PromptSectionProps {
  /** 激活请求进行中。 */
  activatePending: boolean;
  /** 当前页 Prompt 版本。 */
  data: PromptVersionPage | undefined;
  /** 查询错误对象。 */
  error: unknown;
  /** 查询是否失败。 */
  isError: boolean;
  /** 查询是否首次加载中。 */
  isPending: boolean;
  /** 请求激活候选版本。 */
  onActivate: (prompt: PromptVersion) => void;
  /** 打开登记抽屉。 */
  onOpenRegister: () => void;
  /** 重新拉取版本列表。 */
  onRetry: () => void;
}

/**
 * Prompt 区块内容：按加载/错误/列表状态切换，错误只影响本区块。
 * @param props 查询状态与操作回调
 */
function PromptSectionBody({
  activatePending,
  data,
  error,
  isError,
  isPending,
  onActivate,
  onRetry
}: PromptSectionProps) {
  if (isPending) {
    return <LoadingBlock label="Prompt 加载中…" />;
  }
  if (isError || !data) {
    return (
      <PageError
        error={error}
        onRetry={onRetry}
        title="Prompt 版本加载失败，其余配置不受影响。"
      />
    );
  }
  return (
    <>
      {data.items.length === 0 ? (
        <Empty description="暂无 Prompt 版本" />
      ) : (
        <div className="flex flex-col gap-8px">
          {data.items.map(prompt => (
            <div
              className="flex flex-wrap items-center justify-between gap-12px"
              key={prompt.id}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-2px">
                <div className="text-13px">
                  {PROMPT_NAME_LABELS[prompt.name] ?? prompt.name}（{prompt.name}）
                </div>
                <div className="font-mono text-11px text-tertiary">
                  v{prompt.version} · 登记于 {prompt.createdAt.slice(0, 10)}
                </div>
              </div>
              <Tag color={prompt.label === 'ACTIVE' ? 'success' : 'default'}>
                {prompt.label === 'ACTIVE' ? '启用中' : '候选'}
              </Tag>
              <span
                className="max-w-280px truncate font-mono text-11px text-tertiary"
                title={prompt.content}
              >
                {prompt.content.split('\n')[0]}
              </span>
              {prompt.label === 'CANDIDATE' ? (
                <Button
                  aria-label={`激活 Prompt ${prompt.name} v${prompt.version}`}
                  disabled={activatePending}
                  onClick={() => onActivate(prompt)}
                  size="small"
                >
                  激活
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      )}
      <Typography.Paragraph className="mt-12px mb-0! font-mono text-11px text-tertiary">
        版本一经登记不改写（append-only）；登记后为候选，激活即时换轨（旧启用版本降为候选，可再激活回滚）。换模型或改 Prompt 前先跑黄金集回归（见 README SOP）。
      </Typography.Paragraph>
    </>
  );
}

/**
 * Prompt 版本治理区块：版本列表、候选激活入口与区块级加载/错误态。
 * @param props 查询状态与操作回调
 */
export function PromptSection(props: PromptSectionProps) {
  return (
    <Card
      extra={
        <Button
          aria-label="登记 Prompt 新版本"
          onClick={props.onOpenRegister}
          size="small"
        >
          登记 Prompt 新版本
        </Button>
      }
      title="Prompt 模板"
    >
      <PromptSectionBody {...props} />
    </Card>
  );
}
