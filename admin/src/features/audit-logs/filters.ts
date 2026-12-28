import type { AuditLogQuery } from '@/service/api';

/** 模块筛选选项：与后端审计允许落库的模块名一致（旧注解的 auth→account、import→content，llm 等未知值归一为 system）；精确匹配。 */
export const AUDIT_MODULE_OPTIONS = ['account', 'admin', 'content', 'practice', 'ai', 'analytics', 'system'] as const;

export const DEFAULT_PAGE_SIZE = 20;

/** 筛选条件的输入态；空串表示不筛选。 */
export interface AuditLogFilters {
  from: string;
  keyword: string;
  module: string;
  to: string;
}

export const EMPTY_FILTERS: AuditLogFilters = { from: '', keyword: '', module: '', to: '' };

/**
 * 把输入态整理成接口参数：空值不带参，交给后端按缺省口径处理。
 * @param filters 输入态筛选条件
 * @param page 页码，从 1 开始
 * @param size 每页条数
 * @returns 去掉空筛选后的接口参数
 */
export function toAuditLogQuery(filters: AuditLogFilters, page: number, size: number): AuditLogQuery {
  return {
    from: filters.from || undefined,
    keyword: filters.keyword.trim() || undefined,
    module: filters.module || undefined,
    page,
    size,
    to: filters.to || undefined
  };
}
