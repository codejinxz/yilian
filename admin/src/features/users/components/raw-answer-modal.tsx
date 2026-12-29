import { Button, Modal, Typography } from 'antd';

/** 作答原文弹窗展示的数据。 */
export interface RawAnswerView {
  answerText: string;
  ref: string | null;
  score: number | null;
  zh: string;
}

/**
 * 查看作答原文弹窗：展示题目、用户译文、参考译文与判分。
 * @param props.onClose 关闭回调
 * @param props.view 原文展示数据；为空时不渲染
 */
export default function RawAnswerModal({
  onClose,
  view
}: {
  onClose: () => void;
  view: RawAnswerView | null;
}) {
  if (!view) {
    return null;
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
      title="作答原文 · 已记入审计"
      width={560}
    >
      <Typography.Title
        className="mt-0!"
        level={5}
      >
        {view.zh}
      </Typography.Title>
      <Typography.Text className="font-mono text-[11px] text-tertiary">用户译文</Typography.Text>
      <Typography.Paragraph className="font-serif text-base">{view.answerText}</Typography.Paragraph>
      <Typography.Text className="font-mono text-[11px] text-tertiary">参考译文</Typography.Text>
      <Typography.Paragraph className="font-serif text-base text-secondary">
        {view.ref ?? '—'}
      </Typography.Paragraph>
      {view.score !== null ? (
        <Typography.Text className="font-mono text-[11px] text-tertiary">
          判分 {view.score} 分
        </Typography.Text>
      ) : null}
    </Modal>
  );
}
