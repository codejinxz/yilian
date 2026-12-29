import { Alert, Button } from 'antd';

import { getErrorMessage } from '../error';

export interface PageErrorProps {
  /** 错误对象，用于提取后端 message 或兜底文案。 */
  error: unknown;
  /** 兜底描述，默认「请稍后重试」。 */
  fallback?: string;
  /** 重试回调；传入时显示重试按钮。 */
  onRetry?: () => void;
  /** 错误标题，默认「加载失败」。 */
  title?: string;
}

/**
 * 页面级/区块级错误提示：错误标题 + 后端文案 + 重试按钮。
 * @param props 错误对象与重试回调
 */
export function PageError({ error, fallback = '请稍后重试', onRetry, title = '加载失败' }: PageErrorProps) {
  return (
    <Alert
      action={
        onRetry ? (
          <Button
            onClick={onRetry}
            size="small"
            type="primary"
          >
            重试
          </Button>
        ) : null
      }
      description={getErrorMessage(error, fallback)}
      showIcon
      title={title}
      type="error"
    />
  );
}
