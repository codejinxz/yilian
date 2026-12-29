import { Button, Drawer, Input, Select, Space, Typography } from 'antd';

import type { PromptName } from '@/service/api/llm';

import { FormField } from './form-field';
import {
  PROMPT_CONTENT_MAX_CHARS,
  PROMPT_NAME_LABELS,
  PROMPT_SCENE_OPTIONS,
  type PromptFormState
} from './model-constants';

export interface PromptRegisterDrawerProps {
  /** 登记表单状态；为 null 时关闭。 */
  form: PromptFormState | null;
  /** 更新表单字段。 */
  onChange: (next: PromptFormState) => void;
  /** 关闭抽屉。 */
  onClose: () => void;
  /** 提交登记。 */
  onSubmit: () => void;
  /** 提交进行中。 */
  submitting: boolean;
}

/**
 * 登记 Prompt 新版本抽屉：场景白名单与内容码点长度限制在前端先校验。
 * @param props 表单状态与提交回调
 */
export function PromptRegisterDrawer({
  form,
  onChange,
  onClose,
  onSubmit,
  submitting
}: PromptRegisterDrawerProps) {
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
          <span className="font-mono text-11px font-normal text-tertiary">Prompt 模板</span>
          <span>登记 Prompt 新版本</span>
        </div>
      }
      size={560}
    >
      {form ? (
        <>
          <Typography.Paragraph className="mt-0! mb-16px! text-12px text-secondary">
            版本号由服务端分配（该场景现存最大 +1）；登记后为候选版本，激活后才对线上生效。行内容一经登记不可改写。
          </Typography.Paragraph>
          <form
            aria-label="登记 Prompt 新版本表单"
            onSubmit={event => {
              event.preventDefault();
              onSubmit();
            }}
          >
            <FormField
              hint="三条 LLM 链路各维护自己的版本序列；切换场景保留已填内容。"
              label="场景"
            >
              <Select<PromptName>
                aria-label="Prompt 场景"
                className="w-full"
                onChange={value => onChange({ ...form, name: value })}
                options={PROMPT_SCENE_OPTIONS.map(scene => ({
                  label: `${PROMPT_NAME_LABELS[scene]}（${scene}）`,
                  value: scene
                }))}
                value={form.name}
              />
            </FormField>
            <FormField
              hint="整段提示一次登记为一个版本快照；变量在调用时注入，用户答案一律当数据不当指令。"
              label="系统提示全文"
            >
              <Input.TextArea
                aria-label="Prompt 系统提示全文"
                className="font-mono"
                onChange={event => onChange({ ...form, content: event.target.value })}
                placeholder="输入系统提示全文…"
                rows={12}
                value={form.content}
              />
              <div className="mt-4px font-mono text-11px text-tertiary">
                {[...form.content].length} / {PROMPT_CONTENT_MAX_CHARS} 字符
              </div>
            </FormField>
            <Space className="mt-16px">
              <Button
                htmlType="submit"
                loading={submitting}
                type="primary"
              >
                登记为候选版本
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
