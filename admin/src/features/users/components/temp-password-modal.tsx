import { showErrorMessage, showSuccessMessage } from '@/config';
import type { AdminPasswordReset } from '@/service/api/users';
import { Button, Modal, Typography } from 'antd';

import { copyTextToClipboard } from './helpers';

/**
 * 重置密码后的临时口令弹窗：明文只在此弹窗展示一次，关闭后不再保留。
 * @param props.onClose 关闭回调
 * @param props.reset 临时口令回执；为空时不渲染
 */
export default function TempPasswordModal({
  onClose,
  reset
}: {
  onClose: () => void;
  reset: AdminPasswordReset | null;
}) {
  if (!reset) {
    return null;
  }

  /** 复制临时口令；剪贴板不可用时如实提示手动抄写。 */
  async function handleCopy() {
    if (!reset) {
      return;
    }
    const copied = await copyTextToClipboard(reset.temporaryPassword);
    if (copied) {
      showSuccessMessage('已复制临时口令');
      return;
    }
    showErrorMessage('复制失败，请手动抄写');
  }

  return (
    <Modal
      footer={
        <Button
          autoInsertSpace={false}
          onClick={onClose}
          type="primary"
        >
          关闭
        </Button>
      }
      onCancel={onClose}
      open
      title="临时口令（仅显示一次）"
    >
      <Typography.Paragraph>
        用户 {reset.username} 的临时口令仅显示一次，关闭后不再显示；用户下次登录须立即改密。
      </Typography.Paragraph>
      <div className="flex items-center gap-8px">
        <Typography.Text
          className="font-mono"
          code
        >
          {reset.temporaryPassword}
        </Typography.Text>
        <Button
          autoInsertSpace={false}
          onClick={() => {
            handleCopy().catch(() => undefined);
          }}
          size="small"
        >
          复制
        </Button>
      </div>
      <Typography.Paragraph className="mb-0! mt-12px! text-12px text-secondary">
        临时口令仅在本次弹窗中展示，关闭后无法再次查看。
      </Typography.Paragraph>
    </Modal>
  );
}
