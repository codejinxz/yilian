/**
 * 把答题原文响应的 answer 还原成可读译文：语块拼接、整句取 text、看过答案据实说明。
 * @param answer 原始 answer 字段
 * @returns 可直接展示的文本
 */
export function answerToText(answer: unknown): string {
  if (typeof answer !== 'object' || answer === null) {
    return '—';
  }
  const record = answer as Record<string, unknown>;
  if (record.revealed === true) {
    return '（用户直接看了参考答案，未作答）';
  }
  if (typeof record.text === 'string' && record.text !== '') {
    return record.text;
  }
  if (Array.isArray(record.slots)) {
    const values = record.slots
      .map(slot =>
        typeof slot === 'object' &&
        slot !== null &&
        typeof (slot as Record<string, unknown>).value === 'string'
          ? ((slot as Record<string, unknown>).value as string)
          : ''
      )
      .filter(value => value !== '');
    return values.length > 0 ? values.join(' ') : '—';
  }
  return '—';
}

/**
 * 写入剪贴板；浏览器不支持或用户拒绝授权时返回 false，由调用方如实提示。
 * @param text 待复制的文本
 * @returns 是否复制成功
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) {
      return false;
    }
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * 判断是否仍有任意请求在进行中，供统一 loading 防重复提交。
 * @param pendingFlags 各请求的进行中标记
 * @returns 是否存在进行中的请求
 */
export function anyPending(pendingFlags: boolean[]): boolean {
  return pendingFlags.includes(true);
}
