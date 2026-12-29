import { z } from 'zod';

/** 管理端概览聚合：指标、近 7 天活跃、待处理与最近活动。 */
export const adminOverviewSchema = z.object({
  active7d: z.array(
    z.object({
      count: z.number().int().nonnegative(),
      date: z.string()
    })
  ),
  activity: z.array(
    z.object({
      at: z.string(),
      id: z.string(),
      what: z.string(),
      who: z.string()
    })
  ),
  metrics: z.object({
    activeToday: z.number().int().nonnegative(),
    estimatedCost: z.number().nonnegative(),
    totalAttempts: z.number().int().nonnegative(),
    totalUsers: z.number().int().nonnegative()
  }),
  todos: z.array(
    z.object({
      href: z.string(),
      id: z.string(),
      meta: z.string(),
      title: z.string()
    })
  )
});

/** 管理端概览聚合类型。 */
export type AdminOverview = z.infer<typeof adminOverviewSchema>;
