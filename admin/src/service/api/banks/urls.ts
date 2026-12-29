/** 管理端题库端点；路径相对同源 API 根 /api。 */
export const BANK_URLS = {
  /** 题库列表与新建共用路径。 */
  LIST: '/admin/banks',
  /**
   * 单个题库的详情、更新与软删路径。
   * @param bankId 题库 id
   * @returns 编码后的端点路径
   */
  DETAIL: (bankId: string) => `/admin/banks/${encodeURIComponent(bankId)}`,
  /**
   * 题库内题目列表路径。
   * @param bankId 题库 id
   * @returns 编码后的端点路径
   */
  SENTENCES: (bankId: string) => `/admin/banks/${encodeURIComponent(bankId)}/sentences`
} as const;
