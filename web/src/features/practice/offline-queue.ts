import { useEffect, useState } from "react";
import { z } from "zod";
import { submitAttempt } from "@/features/practice/api";
import { type AttemptRequest, attemptRequestSchema } from "@/features/practice/schemas";
import { isTransportError } from "@/lib/api-error";

const STORAGE_KEY = "yilian.offline-attempts.v1";
const CHANGE_EVENT = "yilian:offline-queue";

/** 待同步的离线答卷：request 原样保存以便联网后重放，savedAt 用于展示排队时长。 */
export interface QueuedAttempt {
  request: AttemptRequest;
  savedAt: string;
}

/** 写入失败原因：区分存储不可用、配额不足与一般写入失败，便于页面给出准确提示。 */
export type QueueWriteFailureReason = "storage-unavailable" | "quota-exceeded" | "write-failed";

/** 队列写入结果；失败时调用方不得提示已保存，应保留内存提交并允许重试。 */
export type QueueWriteResult =
  | { ok: true }
  | { ok: false; reason: QueueWriteFailureReason; message: string };

const queuedAttemptSchema = z.object({
  request: attemptRequestSchema,
  savedAt: z.string().min(1),
});

/** 判断存储异常是否属于配额耗尽；各浏览器的错误名与错误码并不统一。 */
function isQuotaError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const candidate = error as { name?: unknown; code?: unknown };
  return (
    candidate.name === "QuotaExceededError" ||
    candidate.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    candidate.code === 22 ||
    candidate.code === 1014
  );
}

/**
 * 读取本地待同步答卷；存储损坏或条目不合 schema 时过滤丢弃非法项，避免补交循环异常。
 * @returns 待同步队列
 */
export function readQueuedAttempts(): QueuedAttempt[] {
  if (typeof localStorage === "undefined") {
    return [];
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const queue: QueuedAttempt[] = [];
    for (const item of parsed) {
      const result = queuedAttemptSchema.safeParse(item);
      if (result.success) {
        queue.push(result.data);
      }
    }
    return queue;
  } catch {
    return [];
  }
}

/**
 * 写入队列并广播变更；写入失败返回明确原因，不向调用方抛出异常。
 * @param queue 新队列
 * @returns 写入结果
 */
function writeQueue(queue: QueuedAttempt[]): QueueWriteResult {
  if (typeof localStorage === "undefined") {
    return { ok: false, reason: "storage-unavailable", message: "本机存储不可用" };
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch (error) {
    return isQuotaError(error)
      ? { ok: false, reason: "quota-exceeded", message: "本机存储空间不足" }
      : { ok: false, reason: "write-failed", message: "本机存储写入失败" };
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  }
  return { ok: true };
}

/**
 * 把一次未提交成功的答卷存入本地队列；同一个 attemptId 不重复入队。
 * @param request attempt 请求
 * @returns 写入结果；失败时调用方需保留内存提交并提示重试
 */
export function enqueueAttempt(request: AttemptRequest): QueueWriteResult {
  const queue = readQueuedAttempts();
  if (queue.some((item) => item.request.attemptId === request.attemptId)) {
    return { ok: true };
  }
  return writeQueue([...queue, { request, savedAt: new Date().toISOString() }]);
}

/**
 * 从队列移除已同步的答卷。
 * @param attemptId attempt id
 * @returns 写入结果
 */
export function removeQueuedAttempt(attemptId: string): QueueWriteResult {
  return writeQueue(readQueuedAttempts().filter((item) => item.request.attemptId !== attemptId));
}

/**
 * 尝试同步全部本地队列；传输失败立即停止，业务冲突保留在队列并返回提示，绝不静默丢弃。
 * 判定用 isTransportError 而非 status===0：2xx 后 body 校验失败同样抛
 * status=0，把它说成「仍然离线」会误导用户（详见 api-error.ts 的根因注释）。
 * @returns 同步成功数（已提交且已从本机队列移除）与仍需处理的提示
 */
export async function flushQueuedAttempts(): Promise<{ synced: number; message: string | null }> {
  const queue = readQueuedAttempts();
  let synced = 0;
  for (const item of queue) {
    try {
      await submitAttempt(item.request);
      const removal = removeQueuedAttempt(item.request.attemptId);
      if (!removal.ok) {
        return {
          synced,
          message: `有一份答卷已提交，但本机队列清理失败（${removal.message}），条目仍保留在本机，下次补交时会再次提交（服务端按幂等键去重）。`,
        };
      }
      synced += 1;
    } catch (error) {
      if (isTransportError(error)) {
        return { synced, message: "仍然离线，待同步答卷已保留在本机。" };
      }
      return {
        synced,
        message:
          error instanceof Error
            ? `有一份答卷未能同步：${error.message}。它仍保留在本机，可稍后重试。`
            : "有一份答卷未能同步，它仍保留在本机。",
      };
    }
  }
  return { synced, message: null };
}

/**
 * 订阅待同步队列长度；AppShell 与练习页共用。
 * @returns 当前待同步数量
 */
export function useOfflineQueueCount(): number {
  const [count, setCount] = useState(() => readQueuedAttempts().length);
  useEffect(() => {
    const update = () => setCount(readQueuedAttempts().length);
    window.addEventListener(CHANGE_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(CHANGE_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return count;
}
