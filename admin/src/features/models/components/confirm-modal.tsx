import { Modal, Typography } from 'antd';
import type { ReactNode } from 'react';

export interface ConfirmModalProps {
  /** 取消按钮文案，默认「取消」。 */
  cancelText?: string;
  /** 确认按钮是否使用危险色。 */
  danger?: boolean;
  /** 操作说明与后果提示。 */
  description: ReactNode;
  /** 提交进行中：禁用关闭与确认，防止重复提交。 */
  loading?: boolean;
  /** 确认按钮文案。 */
  okText: string;
  /** 取消或关闭弹窗。 */
  onCancel: () => void;
  /** 确认回调。 */
  onOk: () => void;
  /** 是否显示弹窗。 */
  open: boolean;
  /** 弹窗标题。 */
  title: string;
}

/**
 * 受控确认弹窗：用于重置、删除与激活等需要二次确认的操作。
 * @param props 弹窗配置与回调
 */
export function ConfirmModal({
  cancelText = '取消',
  danger = false,
  description,
  loading = false,
  okText,
  onCancel,
  onOk,
  open,
  title
}: ConfirmModalProps) {
  return (
    <Modal
      cancelButtonProps={{ disabled: loading }}
      cancelText={cancelText}
      closable={!loading}
      confirmLoading={loading}
      maskClosable={!loading}
      okButtonProps={danger ? { danger: true } : undefined}
      okText={okText}
      onCancel={onCancel}
      onOk={onOk}
      open={open}
      title={title}
    >
      <Typography.Paragraph className="mb-0! text-13px text-secondary">{description}</Typography.Paragraph>
    </Modal>
  );
}
