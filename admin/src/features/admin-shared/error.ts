/**
 * 从请求错误中取出可展示文案：优先后端信封 message/msg，其次 Error.message。
 * @param error 捕获到的错误
 * @param fallback 取不到文案时的兜底
 * @returns 可直接展示的错误文案
 */
export function getErrorMessage(error: unknown, fallback = '操作失败，请稍后重试'): string {
  if (error && typeof error === 'object') {
    const candidate = error as {
      message?: unknown;
      response?: { data?: { message?: unknown; msg?: unknown } };
    };
    const responseMessage = candidate.response?.data?.message ?? candidate.response?.data?.msg;
    if (typeof responseMessage === 'string' && responseMessage.trim() !== '') {
      return responseMessage;
    }
    if (typeof candidate.message === 'string' && candidate.message.trim() !== '') {
      return candidate.message;
    }
  }
  return fallback;
}
