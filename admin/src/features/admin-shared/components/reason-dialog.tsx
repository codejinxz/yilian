import { Button, Input, Modal, Radio, Space, Typography } from 'antd';
import { useEffect, useState } from 'react';

const CUSTOM_OPTION = '其他';

export interface ReasonDialogProps {
  /** 提交进行中：禁用关闭与确认，防止重复提交。 */
  busy?: boolean;
  /** 确认按钮文案，默认「确认」。 */
  confirmText?: string;
  /** 操作说明；可选。 */
  description?: string;
  /** 取消或关闭弹窗。 */
  onCancel: () => void;
  /** 确认提交：reason 为选中的预设或去除首尾空白后的自定义原因（非空）。 */
  onConfirm: (reason: string) => void;
  /** 是否显示弹窗。 */
  open: boolean;
  /** 预设原因列表；首项默认选中，末尾固定追加「其他」。 */
  options: readonly string[];
  /** 弹窗标题。 */
  title: string;
}

/**
 * 敏感写操作的统一原因弹窗：预设原因单选 + 「其他」自定义输入，原因必填。
 * @param props 弹窗配置与回调
 */
export function ReasonDialog({
  busy = false,
  confirmText = '确认',
  description,
  onCancel,
  onConfirm,
  open,
  options,
  title
}: ReasonDialogProps) {
  const [choice, setChoice] = useState<string>(options[0] ?? CUSTOM_OPTION);
  const [custom, setCustom] = useState('');

  // 每次打开重置到第一个预设，避免上一次的选择带到下一个操作
  useEffect(() => {
    if (open) {
      setChoice(options[0] ?? CUSTOM_OPTION);
      setCustom('');
    }
  }, [open, options]);

  const reason = choice === CUSTOM_OPTION ? custom.trim() : choice;
  const allOptions = [...options, CUSTOM_OPTION];

  return (
    <Modal
      closable={!busy}
      footer={
        <Space>
          <Button
            disabled={busy}
            onClick={onCancel}
            type="default"
          >
            取消
          </Button>
          <Button
            disabled={busy || reason === ''}
            loading={busy}
            onClick={() => onConfirm(reason)}
            type="primary"
          >
            {confirmText}
          </Button>
        </Space>
      }
      mask={{ closable: !busy }}
      onCancel={onCancel}
      open={open}
      title={title}
    >
      {description ? (
        <Typography.Paragraph className="text-sm text-secondary">{description}</Typography.Paragraph>
      ) : null}
      <Radio.Group
        className="flex flex-col gap-8px"
        onChange={event => setChoice(String(event.target.value))}
        value={choice}
      >
        <Space direction="vertical" size={8}>
          {allOptions.map(option => (
            <Radio
              key={option}
              value={option}
            >
              {option}
            </Radio>
          ))}
        </Space>
      </Radio.Group>
      {choice === CUSTOM_OPTION ? (
        <Input
          aria-label="自定义原因"
          className="mt-8px"
          maxLength={500}
          onChange={event => setCustom(event.target.value)}
          placeholder="填写具体原因"
          value={custom}
        />
      ) : null}
    </Modal>
  );
}
