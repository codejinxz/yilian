import { Button, Card, Space, Tag, Typography } from 'antd';

import type { LlmConfig, LlmProvider } from '@/service/api/llm';

import { PROTOCOL_LABELS } from './model-constants';

export interface ProviderSectionProps {
  /** 任一目录写操作进行中，禁用以防重复提交。 */
  busy: boolean;
  /** 生效配置视图，用于空目录时的 legacy 说明。 */
  config: LlmConfig;
  /** 激活指定条目。 */
  onActivate: (provider: LlmProvider) => void;
  /** 打开新增抽屉。 */
  onCreate: () => void;
  /** 删除指定条目。 */
  onDelete: (provider: LlmProvider) => void;
  /** 编辑指定条目。 */
  onEdit: (provider: LlmProvider) => void;
  /** 当前 provider 目录。 */
  providers: LlmProvider[];
}

const CARD_META_CLASS = 'font-mono text-12px text-secondary';

/**
 * 密钥状态徽标：入库或环境变量密钥任一存在为有 Key，anthropic 轨允许无 Key。
 * @param props 目录条目
 */
function ProviderKeyTag({ provider }: { provider: LlmProvider }) {
  if (provider.hasKey) {
    return <Tag color="success">有 Key</Tag>;
  }
  if (provider.protocol === 'anthropic-messages') {
    return <Tag>无需 Key</Tag>;
  }
  return <Tag color="warning">缺 Key</Tag>;
}

/**
 * 单条 provider 卡：展示协议、密钥状态与激活态，并提供激活、编辑、删除入口。
 * @param props 条目与操作回调
 */
function ProviderCard({
  busy,
  onActivate,
  onDelete,
  onEdit,
  provider
}: {
  busy: boolean;
  onActivate: (provider: LlmProvider) => void;
  onDelete: (provider: LlmProvider) => void;
  onEdit: (provider: LlmProvider) => void;
  provider: LlmProvider;
}) {
  return (
    <div aria-label={`provider ${provider.id}`}>
      <Card size="small">
        <div className="flex flex-wrap items-center justify-between gap-8px">
          <Space
            size="small"
            wrap
          >
            <span className="text-14px font-medium">{provider.name}</span>
            <span className="font-mono text-11px text-tertiary">{provider.id}</span>
          </Space>
          <Space
            size="small"
            wrap
          >
            <Tag title={PROTOCOL_LABELS[provider.protocol]}>{provider.protocol}</Tag>
            <ProviderKeyTag provider={provider} />
            {provider.hasKey && provider.keyLast4 ? (
              <span className="font-mono text-11px text-tertiary">
                尾号 ••••{provider.keyLast4}
              </span>
            ) : null}
            {provider.active ? <Tag color="success">激活中</Tag> : null}
          </Space>
        </div>
        <div className={`mt-8px ${CARD_META_CLASS}`}>
          {provider.baseUrl}
          <span className="mx-8px text-tertiary">·</span>
          {provider.model}
        </div>
        <Space
          className="mt-12px"
          size="small"
          wrap
        >
          {!provider.active ? (
            <Button
              aria-label={`激活 provider ${provider.id}`}
              disabled={busy}
              onClick={() => onActivate(provider)}
              size="small"
            >
              激活
            </Button>
          ) : null}
          <Button
            aria-label={`编辑 provider ${provider.id}`}
            disabled={busy}
            onClick={() => onEdit(provider)}
            size="small"
          >
            编辑
          </Button>
          <Button
            aria-label={`删除 provider ${provider.id}`}
            danger
            disabled={busy}
            onClick={() => onDelete(provider)}
            size="small"
            title={provider.active ? '激活中的 provider 不能删除，请先激活其他条目' : undefined}
          >
            删除
          </Button>
        </Space>
      </Card>
    </div>
  );
}

/**
 * Provider 目录区块：卡片列表或空目录的 legacy 环境变量直配说明。
 * @param props 目录、配置与操作回调
 */
export function ProviderSection({
  busy,
  config,
  onActivate,
  onCreate,
  onDelete,
  onEdit,
  providers
}: ProviderSectionProps) {
  return (
    <Card
      extra={
        <Button
          aria-label="新增 provider"
          onClick={onCreate}
          size="small"
        >
          新增 provider
        </Button>
      }
      title="Provider 目录"
    >
      <Typography.Paragraph className="mt-0! mb-12px! font-mono text-12px text-secondary">
        多协议多 provider 目录：激活的 provider 是答疑等 AI 功能的数据源，切换即时生效；条目密钥可在抽屉录入（加密入库、不回显）或按条目 ID 走环境变量，删除条目时入库密钥一并删除。
      </Typography.Paragraph>

      {providers.length === 0 ? (
        <Card
          extra={config.providerId ? <Tag>{config.protocol ?? '—'}</Tag> : null}
          size="small"
          title="环境变量直配（legacy 单 provider）"
        >
          <div className={CARD_META_CLASS}>
            {config.baseUrl || '未配置 YILIAN_LLM_BASE_URL'}
            <span className="mx-8px text-tertiary">·</span>
            {config.model || '—'}
          </div>
          <Typography.Paragraph className="mt-8px mb-0! font-mono text-11px text-tertiary">
            目录为空时的回退形态：模型接入在上方「答疑 LLM」卡直接编辑（端点/模型/密钥，保存即时生效），或沿用 YILIAN_LLM_* 环境变量；新增 provider 并激活后由目录接管。
          </Typography.Paragraph>
        </Card>
      ) : (
        <div className="flex flex-col gap-12px">
          {providers.map(provider => (
            <ProviderCard
              busy={busy}
              key={provider.id}
              onActivate={onActivate}
              onDelete={onDelete}
              onEdit={onEdit}
              provider={provider}
            />
          ))}
        </div>
      )}
    </Card>
  );
}
