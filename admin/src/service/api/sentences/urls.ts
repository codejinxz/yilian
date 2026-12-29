/** 管理端题目端点；路径相对同源 API 根 /api。 */
export const SENTENCE_URLS = {
  /** 跨题库题目列表路径。 */
  LIST: '/admin/sentences',
  /** 批量变更状态路径。 */
  BULK_STATUS: '/admin/sentences/bulk-status',
  /** 批量移动路径。 */
  BULK_MOVE: '/admin/sentences/bulk-move',
  /**
   * 单题详情、编辑路径。
   * @param sentenceId 题目 id
   * @returns 编码后的端点路径
   */
  DETAIL: (sentenceId: string) => `/admin/sentences/${encodeURIComponent(sentenceId)}`,
  /**
   * 单题状态流转路径。
   * @param sentenceId 题目 id
   * @returns 编码后的端点路径
   */
  STATUS: (sentenceId: string) => `/admin/sentences/${encodeURIComponent(sentenceId)}/status`
} as const;
