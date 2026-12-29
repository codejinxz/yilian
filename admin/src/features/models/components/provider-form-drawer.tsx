import { Button, Drawer, Input, Select, Space, Typography } from 'antd';

import type { LlmProtocol } from '@/service/api/llm';

import { FormField } from './form-field';
import { PROTOCOL_OPTIONS, type ProviderFormModel, type ProviderFormState } from './model-constants';

export interface ProviderFormDrawerProps {
  /** 抽屉表单状态；为 null 时关闭。 */
  form: ProviderFormModel | null;
  /** 关闭抽屉。 */
  onClose: () => void;
  /** 更新字段状态。 */
  onStateChange: (state: ProviderFormState) => void;
  /** 提交表单。 */
  onSubmit: () => void;
  /** 提交进行中。 */
  submitting: boolean;
}

/**
 * API 密钥字段的写-only 提示文案。
 * @param state 表单字段状态
 * @param isEdit 是否为编辑态
 * @returns 提示文案
 */
function apiKeyHintFor(state: ProviderFormState, isEdit: boolean): string {
  if (isEdit) {
    return state.existingLast4
      ? `已存密钥尾号 ••••${state.existingLast4}（不回显）；留空=不变更，填入=加密覆盖。`
      : '留空=不变更；填入=加密入库覆盖（env 密钥不受影响）。';
  }
  return '可选：填入=加密入库（不回显）；留空则按条目 ID 走环境变量 / legacy。';
}

/**
 * 新增/编辑 provider 抽屉：id 仅创建时可填，apiKey 为写-only 输入且不回填已存值。
 * @param props 表单状态、校验与提交回调
 */
export function ProviderFormDrawer({
  form,
  onClose,
  onStateChange,
  onSubmit,
  submitting
}: ProviderFormDrawerProps) {
  const isEdit = form?.mode === 'edit';

  function close() {
    if (!submitting) {
      onClose();
    }
  }

  return (
    <Drawer
      closable={!submitting}
      maskClosable={!submitting}
      onClose={close}
      open={form !== null}
      title={
        <div className="flex flex-col gap-2px">
          <span className="font-mono text-11px font-normal text-tertiary">Provider 目录</span>
          <span>{isEdit ? '编辑 provider' : '新增 provider'}</span>
        </div>
      }
      size={520}
    >
      {form ? (
        <>
          <Typography.Paragraph className="mt-0! mb-16px! text-12px text-secondary">
            元数据即时生效；API 密钥为写-only——填入=加密入库（不回显），留空=不变更。
          </Typography.Paragraph>
          <form
            aria-label="Provider 表单"
            onSubmit={event => {
              event.preventDefault();
              onSubmit();
            }}
          >
            <FormField
              hint={
                isEdit
                  ? 'id 创建后不可改'
                  : '小写字母/数字/连字符；env 变量名为 YILIAN_LLM_KEY_<大写ID>（连字符转下划线）'
              }
              label="ID"
            >
              <Input
                aria-label="ID"
                className="font-mono"
                disabled={isEdit}
                onChange={event => onStateChange({ ...form.state, id: event.target.value })}
                value={form.state.id}
              />
            </FormField>
            <FormField label="名称">
              <Input
                aria-label="名称"
                onChange={event => onStateChange({ ...form.state, name: event.target.value })}
                value={form.state.name}
              />
            </FormField>
            <FormField label="协议">
              <Select<LlmProtocol>
                allowClear
                aria-label="协议"
                className="w-full"
                onChange={value =>
                  onStateChange({ ...form.state, protocol: (value as LlmProtocol | undefined) ?? '' })
                }
                options={PROTOCOL_OPTIONS}
                placeholder="请选择协议"
                value={form.state.protocol || undefined}
              />
            </FormField>
            <FormField
              hint="anthropic-messages 填到网关前缀（/v1/messages 由客户端拼）；openai-chat 填到 /v4 级前缀；openai-responses 填到 /v1 之前的前缀。"
              label="端点 Base URL"
            >
              <Input
                aria-label="端点 Base URL"
                className="font-mono"
                onChange={event => onStateChange({ ...form.state, baseUrl: event.target.value })}
                value={form.state.baseUrl}
              />
            </FormField>
            <FormField label="模型名">
              <Input
                aria-label="模型名"
                className="font-mono"
                onChange={event => onStateChange({ ...form.state, model: event.target.value })}
                value={form.state.model}
              />
            </FormField>
            <FormField
              hint={apiKeyHintFor(form.state, isEdit)}
              label="API 密钥"
            >
              <Input
                aria-label="API 密钥"
                autoComplete="new-password"
                className="font-mono"
                onChange={event => onStateChange({ ...form.state, apiKey: event.target.value })}
                type="password"
                value={form.state.apiKey}
              />
            </FormField>
            <Space className="mt-16px">
              <Button
                htmlType="submit"
                loading={submitting}
                type="primary"
              >
                保存
              </Button>
              <Button
                disabled={submitting}
                onClick={close}
              >
                取消
              </Button>
            </Space>
          </form>
        </>
      ) : null}
    </Drawer>
  );
}
