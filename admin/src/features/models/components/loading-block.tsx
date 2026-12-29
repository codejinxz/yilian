import { Spin } from 'antd';

export interface LoadingBlockProps {
  /** 区块加载文案。 */
  label: string;
}

/**
 * 区块级加载态：小号加载指示与文案，避免整页被单个区块拖住。
 * @param props 加载文案
 */
export function LoadingBlock({ label }: LoadingBlockProps) {
  return (
    <div className="flex items-center gap-8px py-8px">
      <Spin size="small" />
      <span className="text-12px text-secondary">{label}</span>
    </div>
  );
}
