/** 管理端导入批次端点；路径相对同源 API 根 /api。 */
export const UPLOAD_URLS = {
  /** 批次列表路径。 */
  LIST: '/admin/uploads',
  /** 文件预览路径。 */
  PREVIEW: '/admin/uploads/preview',
  /**
   * 批次详情路径。
   * @param batchId 批次 id
   * @returns 编码后的端点路径
   */
  DETAIL: (batchId: string) => `/admin/uploads/${encodeURIComponent(batchId)}`,
  /**
   * 提交批次路径。
   * @param batchId 批次 id
   * @returns 编码后的端点路径
   */
  COMMIT: (batchId: string) => `/admin/uploads/${encodeURIComponent(batchId)}/commit`,
  /**
   * 回滚批次路径。
   * @param batchId 批次 id
   * @returns 编码后的端点路径
   */
  ROLLBACK: (batchId: string) => `/admin/uploads/${encodeURIComponent(batchId)}/rollback`
} as const;
