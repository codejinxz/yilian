import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingBlock } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { getOpsRateLimits, getOpsSessions, revokeOpsSession } from "@/features/admin/api";
import { queryKeys } from "@/lib/query";
import {
  AdminSection,
  DistRow,
  EmptyRow,
  ReasonDialog,
  Row,
  RowAct,
  RowList,
  RowText,
  StatePill,
  useToastMessage,
} from "../ui";

/** 「填原因」弹窗的一次请求。 */
interface ReasonRequest {
  title: string;
  description: string;
  options: string[];
  onConfirm: (reason: string) => void;
}

/** 吊销原因预设；与运维处置口径一致（自定义走「其他」）。 */
const REVOKE_REASONS = ["设备丢失", "异常登录"];

/** 备份演示数据；备份/恢复演练端点未开放，区块保留内联演示示例标注。 */
const BACKUPS = [
  { at: "今天 02:00", size: "18.4 MB", status: "成功" },
  { at: "昨天 02:00", size: "18.1 MB", status: "成功" },
  { at: "10-21 02:00", size: "17.9 MB", status: "成功" },
];

/** 判分版本演示数据；与「改判写新记录」的 append-only 约定配套。 */
const GRADING_VERSIONS = [
  { key: "normalizer", version: "v2", note: "全半角 + 弯引号 + 去标点" },
  { key: "rubric", version: "v3", note: "五维 100 分" },
  { key: "prompt", version: "v5", note: "整句翻译批改" },
  { key: "engine", version: "v1", note: "本地规则 + 模型" },
];

/**
 * 运维页签：会话列表与手动吊销、Redis 限流投影、备份恢复演练与判分版本重放。
 * 会话与限流走真实端点（API §8.21–§8.23）；备份与判分版本尚无专属端点，保留内联演示示例。
 */
export function OpsPage() {
  const { show: toast, node: toastNode } = useToastMessage();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [drillMessage, setDrillMessage] = useState("");
  const [reasonRequest, setReasonRequest] = useState<ReasonRequest | null>(null);

  const sessionsQuery = useQuery({
    queryKey: queryKeys.admin.opsSessions({ page, size }),
    queryFn: ({ signal }) => getOpsSessions({ page, size }, signal),
  });

  const rateLimitsQuery = useQuery({
    queryKey: queryKeys.admin.opsRateLimits,
    queryFn: ({ signal }) => getOpsRateLimits(signal),
    staleTime: 15_000,
  });

  const revokeMutation = useMutation({
    mutationFn: ({ sessionId, reason }: { sessionId: string; reason: string }) =>
      revokeOpsSession(sessionId, reason),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "ops-sessions"] });
      toast(`已吊销会话 ${variables.sessionId.slice(0, 8)}`);
    },
    onError: (error) => {
      toast(error instanceof Error ? error.message : "吊销失败，请重试");
    },
  });

  return (
    <div>
      <AdminSection title="会话">
        <p className="mb-3 font-mono text-[11px] tracking-[0.06em] text-ink-faint">
          refresh 会话列表；sessionId 为会话行主键，凭据只出摘要。改密或停用会吊销该用户全部会话。
        </p>
        {sessionsQuery.isPending ? (
          <LoadingBlock label="正在载入会话…" />
        ) : sessionsQuery.isError ? (
          <ErrorState
            error={sessionsQuery.error}
            onRetry={() => void sessionsQuery.refetch()}
            variant="admin"
          />
        ) : (
          <>
            <RowList>
              {sessionsQuery.data.items.length === 0 ? (
                <EmptyRow>没有活跃会话。</EmptyRow>
              ) : (
                sessionsQuery.data.items.map((session) => (
                  <Row key={session.sessionId}>
                    <RowText
                      main={session.username ?? "未知用户"}
                      meta={`${session.sessionDigest} · ${session.ip ?? "IP 未知"}`}
                    />
                    <StatePill tone="muted">活跃</StatePill>
                    <RowAct
                      onClick={() =>
                        setReasonRequest({
                          title: "吊销会话",
                          description: `将吊销 ${session.username ?? "该用户"} 的会话，旧 Cookie 立即 401，用户需重新登录。`,
                          options: REVOKE_REASONS,
                          onConfirm: (reason) => {
                            revokeMutation.mutate({ sessionId: session.sessionId, reason });
                          },
                        })
                      }
                    >
                      吊销
                    </RowAct>
                  </Row>
                ))
              )}
            </RowList>
            <Pagination
              page={sessionsQuery.data.page}
              size={sessionsQuery.data.size}
              total={sessionsQuery.data.total}
              totalPages={sessionsQuery.data.totalPages}
              hasNext={sessionsQuery.data.hasNext}
              onPageChange={setPage}
              onSizeChange={(next) => {
                setSize(next);
                setPage(1);
              }}
            />
          </>
        )}
      </AdminSection>

      <AdminSection title="限流">
        <p className="mb-3 font-mono text-[11px] tracking-[0.06em] text-ink-faint">
          Redis 滑动窗口计数投影（计数/窗口为 TTL 近似）；阈值由服务端限流配置决定，不随计数展示。
        </p>
        {rateLimitsQuery.isPending ? (
          <LoadingBlock label="正在载入限流计数…" />
        ) : rateLimitsQuery.isError ? (
          <ErrorState
            error={rateLimitsQuery.error}
            onRetry={() => void rateLimitsQuery.refetch()}
            variant="admin"
          />
        ) : rateLimitsQuery.data.degraded ? (
          <p role="status" className="text-[12.5px] leading-[1.75] text-ink-muted">
            {rateLimitsQuery.data.hint ?? "Redis 不可用，限流计数暂不可见。"}
          </p>
        ) : (
          <div className="space-y-4">
            {rateLimitsQuery.data.items.length === 0 ? (
              <EmptyRow>当前窗口内没有限流计数记录。</EmptyRow>
            ) : (
              rateLimitsQuery.data.items.map((item) => (
                <DistRow
                  key={`${item.dimension}:${item.scene}:${item.target}`}
                  label={`${item.dimension === "ip" ? "IP" : "账号"} · ${item.scene}`}
                  note={`${item.target} · 计数 ${item.count} · 窗口约 ${item.windowSeconds ?? "—"} 秒`}
                />
              ))
            )}
          </div>
        )}
      </AdminSection>

      <AdminSection title="备份与恢复">
        <p className="mb-3 font-mono text-[11px] tracking-[0.06em] text-ink-faint">
          以下为演示示例数据（备份列表与演练尚未接真实端点）。
        </p>
        <RowList>
          {BACKUPS.map((backup) => (
            <Row key={backup.at}>
              <RowText main={backup.at} meta={`${backup.size} · mysqldump --single-transaction`} />
              <StatePill tone="ok">{backup.status}</StatePill>
              <span aria-hidden="true" />
            </Row>
          ))}
        </RowList>
        {drillMessage ? (
          <p
            role="status"
            className="mt-3 font-mono text-[11px] leading-[1.7] tracking-[0.06em] text-moss"
          >
            {drillMessage}
          </p>
        ) : null}
        <div className="mt-9 flex gap-3.5">
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setDrillMessage("演练完成：隔离恢复 1h42m，核心表校验和一致，登录与判分均通过。");
              toast("恢复演练通过（演示）");
            }}
          >
            跑一次恢复演练
          </button>
        </div>
      </AdminSection>

      <AdminSection title="判分版本">
        <p className="mb-3 font-mono text-[11px] tracking-[0.06em] text-ink-faint">
          以下为演示示例数据（版本列表接口未开放）；每条答题记录都绑定这些版本，改判写新记录不覆盖旧分。
        </p>
        <RowList>
          {GRADING_VERSIONS.map((item) => (
            <Row key={item.key}>
              <RowText main={`${item.key} ${item.version}`} meta={item.note} />
              <span aria-hidden="true" />
              <span aria-hidden="true" />
            </Row>
          ))}
        </RowList>
      </AdminSection>

      <ReasonDialog
        open={reasonRequest !== null}
        title={reasonRequest?.title ?? ""}
        description={reasonRequest?.description ?? ""}
        options={reasonRequest?.options ?? REVOKE_REASONS}
        busy={revokeMutation.isPending}
        onCancel={() => setReasonRequest(null)}
        onConfirm={(reason) => {
          const request = reasonRequest;
          setReasonRequest(null);
          request?.onConfirm(reason);
        }}
      />

      {toastNode}
    </div>
  );
}
