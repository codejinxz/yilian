import { Alert, Button, Card, Input, Space, Tag, Typography } from 'antd';

import type { LlmConfig, LlmProvider } from '@/service/api/llm';

import { type LegacyFormState, askLinkageLabel } from './model-constants';

export interface LlmConfigCardProps {
  /** 当前激活的目录条目；legacy 形态为 null。 */
  activeProvider: LlmProvider | null;
  /** 生效配置视图。 */
  config: LlmConfig;
  /** legacy 内联表单；config 到位前为 null。 */
  legacyForm: LegacyFormState | null;
  /** 用户编辑 legacy 表单字段。 */
  onLegacyChange: (next: LegacyFormState) => void;
  /** 打开重置确认弹窗。 */
  onReset: () => void;
  /** 保存 legacy 配置。 */
  onSave: () => void;
  /** 切换答疑开关。 */
  onToggle: () => void;
  /** legacy 配置保存中。 */
  savePending: boolean;
  /** 开关切换中。 */
  togglePending: boolean;
}

const CELL_LABEL_CLASS = 'font-mono text-11px text-tertiary';

/**
 * 解析配置来源徽标：目录激活优先，其次看 tutor 覆盖来源。
 * @param activeProvider 当前激活的目录条目
 * @param config 配置视图
 * @returns 展示文案
 */
function sourceLabelFor(activeProvider: LlmProvider | null, config: LlmConfig): string {
  if (activeProvider) {
    return '目录';
  }
  return config.source === 'custom' ? '自定义' : '环境变量';
}

/**
 * legacy 密钥输入框的写-only 提示文案。
 * @param config 配置视图
 * @returns 提示文案
 */
function legacyKeyHint(config: LlmConfig): string {
  if (config.keyLast4) {
    return `已存密钥尾号 ••••${config.keyLast4}（不回显）；留空=不变更，填入=加密覆盖。`;
  }
  if (config.hasKey) {
    return '密钥经环境变量注入（不回显）；填入=加密入库覆盖。';
  }
  return '可选：填入=加密入库（不回显）；留空则走环境变量 YILIAN_LLM_API_KEY。';
}

/**
 * 凭证状态与模型/端点字段：目录激活态只读展示，legacy 态提供内联输入与写-only 密钥。
 * @param props 配置、legacy 表单与字段变更回调
 */
function ConfigFields({
  activeProvider,
  config,
  legacyForm,
  onLegacyChange
}: Pick<LlmConfigCardProps, 'activeProvider' | 'config' | 'legacyForm' | 'onLegacyChange'>) {
  function patchLegacy(patch: Partial<LegacyFormState>) {
    if (!legacyForm) {
      return;
    }
    onLegacyChange({ ...legacyForm, ...patch });
  }

  return (
    <div className="flex flex-wrap gap-x-40px gap-y-16px">
      <div className="flex flex-col gap-6px">
        <div className={CELL_LABEL_CLASS}>凭证状态</div>
        <div>
          <Tag color={config.credentialsComplete ? 'success' : 'warning'}>
            {config.credentialsComplete ? '已配置' : '未配置'}
          </Tag>
        </div>
      </div>

      {activeProvider ? (
        <>
          <div className="flex flex-col gap-6px">
            <div className={CELL_LABEL_CLASS}>当前模型</div>
            <div className="font-mono text-12px">{config.model || '—'}</div>
          </div>
          <div className="flex min-w-240px flex-col gap-6px">
            <div className={CELL_LABEL_CLASS}>生效端点</div>
            <div className="font-mono text-12px">{config.baseUrl || '—'}</div>
          </div>
        </>
      ) : (
        <>
          <div className="flex min-w-220px flex-1 flex-col gap-6px">
            <div className={CELL_LABEL_CLASS}>当前模型</div>
            {legacyForm ? (
              <Input
                aria-label="当前模型"
                className="font-mono"
                onChange={event => patchLegacy({ model: event.target.value })}
                value={legacyForm.model}
              />
            ) : (
              <div className="font-mono text-12px">—</div>
            )}
          </div>
          <div className="flex min-w-280px flex-1 flex-col gap-6px">
            <div className={CELL_LABEL_CLASS}>生效端点</div>
            {legacyForm ? (
              <Input
                aria-label="生效端点"
                className="font-mono"
                onChange={event => patchLegacy({ baseUrl: event.target.value })}
                value={legacyForm.baseUrl}
              />
            ) : (
              <div className="font-mono text-12px">—</div>
            )}
          </div>
        </>
      )}

      <div className="flex flex-col gap-6px">
        <div className={CELL_LABEL_CLASS}>答疑关联</div>
        <div>
          <Tag color={config.enabled && config.credentialsComplete ? 'success' : 'default'}>
            {askLinkageLabel(config.enabled, config.credentialsComplete)}
          </Tag>
        </div>
      </div>

      {!activeProvider ? (
        <div className="flex min-w-240px flex-1 flex-col gap-6px">
          <div className={CELL_LABEL_CLASS}>答疑 API 密钥</div>
          {legacyForm ? (
            <Input
              aria-label="答疑 API 密钥"
              autoComplete="new-password"
              className="font-mono"
              onChange={event => patchLegacy({ apiKey: event.target.value })}
              type="password"
              value={legacyForm.apiKey}
            />
          ) : (
            <div className="font-mono text-12px">—</div>
          )}
          <div className="font-mono text-11px text-tertiary">{legacyKeyHint(config)}</div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 缺凭证指引：按当前生效形态区分目录 provider 动态环境变量与 legacy 两件套。
 * @param props 配置视图
 */
function CredentialWarning({ config }: { config: LlmConfig }) {
  if (config.credentialsComplete) {
    return null;
  }
  if (config.providerId && config.providerId !== 'legacy') {
    const envName = `YILIAN_LLM_KEY_${config.providerId.replaceAll('-', '_').toUpperCase()}`;
    return (
      <Alert
        className="mt-16px"
        description={
          <div className="flex flex-col gap-6px">
            <div className="font-mono text-12px">
              {envName}
              {config.protocol === 'anthropic-messages'
                ? '（anthropic-messages 轨可缺省，端点必填）'
                : '（模型服务密钥）'}
            </div>
            <div className="font-mono text-11px">
              API Key 经加密入库或环境变量注入，明文不回显、不进日志。
            </div>
          </div>
        }
        showIcon
        title={`激活的 provider「${config.providerId}」凭证不齐：编辑该条目录入 API 密钥（加密入库、即时生效无需重启），或设置对应环境变量。`}
        type="warning"
      />
    );
  }
  return (
    <Alert
      className="mt-16px"
      description={
        <div className="flex flex-col gap-6px">
          <div className="font-mono text-12px">
            YILIAN_LLM_BASE_URL（OpenAI 兼容端点，如 https://open.bigmodel.cn/api/paas/v4）
            <br />
            YILIAN_LLM_API_KEY（模型服务密钥）
          </div>
          <div className="font-mono text-11px">
            API Key 可加密入库或经环境变量注入，明文不回显、不进日志。
          </div>
        </div>
      }
      showIcon
      title="尚未配置模型凭证，答疑与后续 AI 功能均不可用。可直接在上方填写端点并录入 API 密钥（保存即时生效、加密入库），或在部署环境设置以下两个环境变量："
      type="warning"
    />
  );
}

/**
 * 配置卡操作区：启停按钮与 legacy 态的保存/重置入口。
 * @param props 配置、legacy 表单与操作回调
 */
function ConfigActions({
  activeProvider,
  config,
  legacyForm,
  onReset,
  onSave,
  onToggle,
  savePending,
  togglePending
}: Pick<
  LlmConfigCardProps,
  | 'activeProvider'
  | 'config'
  | 'legacyForm'
  | 'onReset'
  | 'onSave'
  | 'onToggle'
  | 'savePending'
  | 'togglePending'
>) {
  return (
    <Space
      className="mt-16px"
      wrap
    >
      <Button
        disabled={togglePending || (!activeProvider && !legacyForm)}
        loading={togglePending}
        onClick={onToggle}
      >
        {config.enabled ? '停用答疑' : '启用答疑'}
      </Button>
      {!activeProvider ? (
        <>
          <Button
            disabled={savePending || !legacyForm}
            loading={savePending}
            onClick={onSave}
            type="primary"
          >
            保存答疑配置
          </Button>
          <Button
            disabled={savePending || !legacyForm}
            onClick={onReset}
          >
            重置为环境默认
          </Button>
        </>
      ) : null}
      <span className="font-mono text-11px text-tertiary">
        保存即时生效，无需重启；改动写入操作日志。
      </span>
    </Space>
  );
}

/**
 * 配置卡底部状态说明：目录态编辑入口、未开放与缺凭证的下一步提示。
 * @param props 配置与激活条目
 */
function ConfigNotes({
  activeProvider,
  config
}: Pick<LlmConfigCardProps, 'activeProvider' | 'config'>) {
  const missingCredentialsEnabled = config.enabled && !config.credentialsComplete;
  return (
    <>
      {activeProvider ? (
        <Typography.Paragraph className="mt-12px mb-0! font-mono text-11px text-tertiary">
          目录激活态：当前模型、生效端点与密钥在上方 provider 卡「编辑」抽屉中修改，保存即时生效。
        </Typography.Paragraph>
      ) : null}
      {config.credentialsComplete && !config.enabled ? (
        <Typography.Paragraph className="mt-12px mb-0! font-mono text-11px text-tertiary">
          答疑未开放：练习页不出现「问一问」入口；开启后即时生效。
        </Typography.Paragraph>
      ) : null}
      {missingCredentialsEnabled ? (
        <Typography.Paragraph className="mt-12px mb-0! font-mono text-11px text-tertiary">
          {activeProvider
            ? '开关已开启但未生效（缺凭证）：在激活条目的抽屉里录入 API 密钥或设置对应环境变量后自动可用；练习页暂不出现「问一问」入口。'
            : '开关已开启但未生效（缺凭证）：在上方补齐端点与密钥（保存即时生效）后自动可用；练习页暂不出现「问一问」入口。'}
        </Typography.Paragraph>
      ) : null}
    </>
  );
}

/**
 * 答疑 LLM 状态卡：展示生效来源、凭证与答疑关联，并在 legacy 形态提供内联编辑。
 * @param props 配置、legacy 表单与操作回调
 */
export function LlmConfigCard(props: LlmConfigCardProps) {
  const { activeProvider, config } = props;
  const askOpen = config.enabled && config.credentialsComplete;

  return (
    <Card
      extra={<Tag color={askOpen ? 'success' : 'default'}>{askOpen ? '运行中' : '未开放'}</Tag>}
      title={
        <Space
          size="small"
          wrap
        >
          <span className="text-14px font-medium">答疑 LLM</span>
          {config.protocol ? (
            <Tag>{config.protocol}</Tag>
          ) : (
            <span className="font-mono text-11px text-tertiary">未配置</span>
          )}
          <Tag>{sourceLabelFor(activeProvider, config)}</Tag>
        </Space>
      }
    >
      <ConfigFields
        activeProvider={activeProvider}
        config={config}
        legacyForm={props.legacyForm}
        onLegacyChange={props.onLegacyChange}
      />
      <CredentialWarning config={config} />
      <ConfigActions
        activeProvider={activeProvider}
        config={config}
        legacyForm={props.legacyForm}
        onReset={props.onReset}
        onSave={props.onSave}
        onToggle={props.onToggle}
        savePending={props.savePending}
        togglePending={props.togglePending}
      />
      <ConfigNotes
        activeProvider={activeProvider}
        config={config}
      />
    </Card>
  );
}
