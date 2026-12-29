import { request } from '@/service/request';

import { type AdminOverview, adminOverviewSchema } from './schema';
import { OVERVIEW_URLS } from './urls';

/**
 * 管理端概览聚合：四项指标、近 7 天活跃、待处理与最近活动。
 * @param signal 供 TanStack Query 取消旧请求
 * @returns 概览数据
 */
export function getAdminOverview(signal?: AbortSignal): Promise<AdminOverview> {
  return request<AdminOverview>({ signal, url: OVERVIEW_URLS.SUMMARY }).then(data =>
    adminOverviewSchema.parse(data)
  );
}
