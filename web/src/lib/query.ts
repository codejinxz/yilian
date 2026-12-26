import { QueryClient, queryOptions } from "@tanstack/react-query";
import { getSettings } from "@/features/auth/api";
import type { UserSettings } from "@/features/auth/schemas";
import { getToday } from "@/features/practice/api";
import type { Today } from "@/features/practice/schemas";
import { ApiError, api, type CurrentUser } from "@/lib/api";

/**
 * 统一的 Query key 工厂；所有失效逻辑从这里取 key，避免页面各自拼字符串产生孤儿缓存。
 */
export const queryKeys = {
  me: ["auth", "me"] as const,
  settings: ["me", "settings"] as const,
  /** 两步验证状态；注册/关闭后失效重取。 */
  totpStatus: ["auth", "totp-status"] as const,
  today: ["practice", "today"] as const,
  nextPractice: (params: {
    bankId?: string;
    mode?: "CLOZE" | "FREE";
    sentenceId?: string;
    tag?: string;
    excludeIds?: string[];
    excludeSentenceId?: string;
    /** 只在错题池取题；errors 进参数即进 key，错题取题与同参数普通取题不共用缓存。 */
    errors?: boolean;
  }) => ["practice", "next", params] as const,
  attempt: (attemptId: string) => ["practice", "attempt", attemptId] as const,
  reviews: (params: {
    page?: number;
    size?: number;
    state?: "NEW" | "LEARNING" | "MASTERED";
    mode?: "CLOZE" | "FREE";
    due?: boolean;
  }) => ["practice", "reviews", params] as const,
  wrongQuestions: (params: Record<string, unknown>) =>
    ["practice", "wrong-questions", params] as const,
  /** 练习选题句列表：按题库缓存，打开选题面板时取第一页。 */
  pickerSentences: (bankId: string) => ["content", "picker-sentences", bankId] as const,
  accuracy: (params: { from: string; to: string }) => ["analytics", "accuracy", params] as const,
  errorTags: (params: { from: string; to: string }) => ["analytics", "error-tags", params] as const,
  admin: {
    users: (params: Record<string, unknown>) => ["admin", "users", params] as const,
    auditLogs: (params: Record<string, unknown>) => ["admin", "audit-logs", params] as const,
    errorLogs: (params: Record<string, unknown>) => ["admin", "error-logs", params] as const,
    errorLog: (id: string) => ["admin", "error-logs", id] as const,
    banks: (params: Record<string, unknown>) => ["admin", "banks", params] as const,
    bankSentences: (bankId: string, params: Record<string, unknown>) =>
      ["admin", "banks", bankId, "sentences", params] as const,
    imports: (params: Record<string, unknown>) => ["admin", "imports", params] as const,
    importBatch: (batchId: string, params: Record<string, unknown>) =>
      ["admin", "imports", batchId, params] as const,
    llmConfig: ["admin", "llm-config"] as const,
    /** 申诉分页（终审页签）；终审后按 key 失效。 */
    appeals: (params: Record<string, unknown>) => ["admin", "appeals", params] as const,
    /** provider 目录：列表 + 每项 hasKey/active；激活切换后连带失效 llmConfig。 */
    llmProviders: ["admin", "llm-providers"] as const,
    /** 本月用量视图（预算护栏）：配置保存后连带失效（预算改变影响状态徽标）。 */
    llmUsage: ["admin", "llm-usage"] as const,
    /** Prompt 版本治理：登记/激活后按 key 失效。 */
    prompts: ["admin", "prompts"] as const,
    /** 运维页会话分页：吊销后按 key 失效。 */
    opsSessions: (params: Record<string, unknown>) => ["admin", "ops-sessions", params] as const,
    /** 运维页限流投影：旁路读，短缓存。 */
    opsRateLimits: ["admin", "ops-rate-limits"] as const,
  },
};

/**
 * 当前用户查询；网络错误与 5xx 只重试一次，401/403 不重试。
 */
export const meQueryOptions = queryOptions<CurrentUser>({
  queryKey: queryKeys.me,
  queryFn: ({ signal }) => api.me(signal),
  staleTime: 30_000,
  retry: (failureCount, error) =>
    failureCount < 1 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
});

/**
 * 用户设置查询；主题、每日目标等都在这里，Zustand 只保存本地主题偏好。
 */
export const settingsQueryOptions = queryOptions<UserSettings>({
  queryKey: queryKeys.settings,
  queryFn: ({ signal }) => getSettings(signal),
  staleTime: 60_000,
  retry: (failureCount, error) =>
    failureCount < 1 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
});

/**
 * 今日启动台查询；窗口重新聚焦时刷新，跨过本地日界后能拿到新数字。
 */
export const todayQueryOptions = queryOptions<Today>({
  queryKey: queryKeys.today,
  queryFn: ({ signal }) => getToday(signal),
  staleTime: 15_000,
  refetchOnWindowFocus: true,
  retry: (failureCount, error) =>
    failureCount < 1 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
});

/**
 * 创建应用级 QueryClient：查询只对网络错误和 5xx 重试一次，mutation 不自动重试，避免重复提交。
 * @returns 配置好的 QueryClient
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          failureCount < 1 &&
          (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
        refetchOnWindowFocus: false,
        staleTime: 30_000,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}
