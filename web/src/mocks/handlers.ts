import { registerRequestSchema } from "@/features/auth/schemas";
import { gradeCloze, gradeFree } from "@/features/practice/grading";
import {
  type AttemptResponse,
  attemptRequestSchema,
  type GradingResult,
  type PracticeSentence,
  type Review,
} from "@/features/practice/schemas";
import type { Accuracy, ErrorTags } from "@/features/stats/schemas";
import type { BankView } from "@/features/uploads/schemas";
import { ApiError } from "@/lib/api-error";
import { localDateString } from "@/utils/format";
import {
  getMockDb,
  type MockAttempt,
  type MockDb,
  type MockReview,
  type MockSentence,
  type MockUser,
  nextMockId,
  paginate,
  persistMockDb,
} from "./db";

const MOCK_DELAY_MS = 45;
const DEFAULT_PAGE_SIZE = 20;

/**
 * mock 请求前的固定延迟，让 loading / pending 状态在演示中真实出现，但不拖慢测试。
 */
async function delay(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
}

/**
 * 抛出带 HTTP 状态与业务码的 mock 错误，由请求层统一转成 ApiError 展示。
 * @param status HTTP 状态
 * @param code 业务码
 * @param message 中文提示
 * @param data 失败载荷（如 40305 的 challengeToken）；缺省不带
 */
function fail(status: number, code: number, message: string, data?: unknown): never {
  throw new ApiError(status, code, message, undefined, data);
}

/**
 * 当前 mock 登录用户；禁用或已删除账号视为未登录。
 * @param db mock 数据库
 * @returns 当前用户或 null
 */
function currentUser(db: MockDb): MockUser | null {
  if (!db.sessionUserId) {
    return null;
  }
  const user = db.users.find((item) => item.id === db.sessionUserId);
  if (!user || !user.enabled || user.deleted) {
    return null;
  }
  return user;
}

/** 游客回退用户的用户名；与 db.ts 种子保持一致。 */
const GUEST_USERNAME = "游客";

/**
 * 要求已登录；未登录时回退到种子「游客」演示用户，让 mock 模式下游客可刷全部练习页。
 * 登录/注册切换 sessionUserId，登出回到游客态。
 * @param db mock 数据库
 * @returns 当前用户（真实登录用户或游客）
 */
function requireUser(db: MockDb): MockUser {
  const user = currentUser(db);
  if (user) {
    return user;
  }
  const guest = db.users.find(
    (item) => item.username === GUEST_USERNAME && item.enabled && !item.deleted,
  );
  if (!guest) {
    fail(401, 40100, "请先登录");
  }
  return guest;
}

/**
 * 当前用户的最小视图，不返回密码与设置。
 * @param user mock 用户
 * @returns API 用户结构
 */
function toCurrentUser(user: MockUser) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    passwordChanged: true,
    // TODO(mock): 演示数据，真实接口落地后删除——会话补充邮箱与答题数，供壳层展示。
    email: user.email,
    attemptsCount: user.attemptsCount,
  };
}

/**
 * 构造登录/刷新响应。
 * @param user mock 用户
 * @returns AuthResponse
 */
function authResponse(user: MockUser) {
  return {
    accessToken: `mock-access-${user.id}`,
    tokenType: "Bearer",
    expiresIn: 900,
    user: toCurrentUser(user),
  };
}

/**
 * 句子视图裁掉 mock 内部的 bankId。
 * @param sentence mock 句子
 * @returns API SentenceView
 */
function toSentence(sentence: MockSentence) {
  const { bankId: _bankId, ...view } = sentence;
  return view;
}

/**
 * 复习卡裁掉 mock 内部的 userId，并 join 句子补中文（API 契约不含，复习行用它替代裸 ID）。
 * @param review mock 复习卡
 * @param db mock 数据库
 * @returns API Review
 */
function toReview(review: MockReview, db: MockDb): Review {
  const { userId: _userId, ...view } = review;
  // TODO(mock): 演示数据，真实接口落地后删除——mock 复习卡 join 句子补中文，避免复习行显示裸 ID。
  const zh = db.sentences.find((sentence) => sentence.id === review.sentenceId)?.zh ?? null;
  return { ...view, zh };
}

/**
 * 复核/端到端响应中使用的复习卡。
 * @param review mock 卡或 null
 * @param db mock 数据库
 * @returns Review 或 null
 */
function reviewOrNull(review: MockReview | null, db: MockDb): Review | null {
  return review ? toReview(review, db) : null;
}

/**
 * 读取 JSON 请求体；解析失败对应 40001。
 * @param init fetch 初始化
 * @returns 解析后的 body
 */
async function readBody(init: RequestInit): Promise<unknown> {
  const body = init.body;
  if (body === undefined || body === null) {
    return null;
  }
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    return body;
  }
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      fail(400, 40001, "请求体格式不正确");
    }
  }
  return body;
}

/**
 * 从 JSON body 中取对象。
 * @param body 已解析 body
 * @returns 对象或空对象
 */
function asObject(body: unknown): Record<string, unknown> {
  return typeof body === "object" && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

/**
 * 解析分页参数；越界或非数字按契约返回 40004。
 * @param params URL 查询参数
 * @returns page/size
 */
function pagination(params: URLSearchParams): { page: number; size: number } {
  const page = Number(params.get("page") ?? 1);
  const size = Number(params.get("size") ?? DEFAULT_PAGE_SIZE);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(size) || size < 1 || size > 100) {
    fail(400, 40004, "分页参数不合法");
  }
  return { page, size };
}

/**
 * 按 YYYY-MM-DD 区间过滤 ISO 时间。
 * @param iso ISO 时间
 * @param from 起始本地日期
 * @param to 结束本地日期
 * @returns 是否落在区间内
 */
function inDateRange(iso: string, from: string | null, to: string | null): boolean {
  const day = iso.slice(0, 10);
  if (from && day < from) {
    return false;
  }
  if (to && day > to) {
    return false;
  }
  return true;
}

/**
 * 判断题库是否对当前用户可见。
 * @param bank 题库
 * @param user 当前用户或 null
 * @returns 是否可访问
 */
function canAccessBank(bank: BankView, user: MockUser | null): boolean {
  if (bank.status !== "PUBLISHED" && user?.role !== "ADMIN" && bank.ownerId !== user?.id) {
    return false;
  }
  if (bank.visibility === "PUBLIC") {
    return true;
  }
  if (!user) {
    return false;
  }
  return user.role === "ADMIN" || bank.ownerId === user.id;
}

/**
 * 计算复习卡四档评分；与 DATA-MODEL §8.2 的派生规则一致。
 * @param score 分数；REVEAL 为 null
 * @param hintsUsed 提示次数
 * @param durationMs 作答耗时
 * @param kind 提交类型
 * @returns 1–4
 */
function deriveRating(
  score: number | null,
  hintsUsed: number,
  durationMs: number,
  kind: "FIRST" | "RETRY" | "REVEAL",
): number {
  if (kind === "REVEAL" || score === null || score < 60) {
    return 1;
  }
  if (score < 100) {
    return 2;
  }
  if (hintsUsed > 0) {
    return 3;
  }
  return durationMs <= 60_000 ? 4 : 3;
}

/**
 * 按句子查归属题库；句子可能挂在已下架的题库上，缺失时给一个不可访问的占位题库，
 * 让 canAccessBank 统一拒绝，与「下架题库的句子不再出题」一致。
 * @param db mock 数据库
 * @param sentence 句子
 * @returns 句子归属的题库或不可访问占位
 */
function bankOf(db: MockDb, sentence: MockSentence): BankView {
  return (
    db.banks.find((bank) => bank.id === sentence.bankId) ?? {
      id: sentence.bankId,
      ownerId: null,
      name: "",
      description: null,
      visibility: "PRIVATE",
      status: "DISABLED",
      version: 0,
      sentenceCount: 0,
    }
  );
}

/**
 * 更新或创建复习卡；RETRY 不排程。
 * 间隔规则与 lib/local-engine/engine.ts 的 scheduleReview 保持一致：
 * - 答错 / 看答案 → LEARNING、明天到期、lapses+1；
 * - 学习中全对 → 间隔 min(7, 原间隔+2)，间隔 ≥5 归档 MASTERED；
 * - 已归档全对 → 保持 MASTERED，只刷新复习痕迹，不动下次到期时间；
 * - 新题全对 → 保持 NEW 不建卡（错才入队），已有的 NEW 卡同样不动。
 * @param db mock 数据库
 * @param user 用户
 * @param sentence 句子
 * @param mode 模式
 * @param rating 评分
 * @param score 分数
 * @param kind 提交类型
 * @returns 更新后的卡；RETRY 且没有卡、或新题全对时为 null
 */
function scheduleReview(
  db: MockDb,
  user: MockUser,
  sentence: MockSentence,
  mode: "CLOZE" | "FREE",
  rating: number,
  score: number | null,
  kind: "FIRST" | "RETRY" | "REVEAL",
): MockReview | null {
  let card = db.reviews.find(
    (item) => item.userId === user.id && item.sentenceId === sentence.id && item.mode === mode,
  );
  if (kind === "RETRY") {
    return card ?? null;
  }

  const now = new Date();
  const failed = kind === "REVEAL" || score === null || score < 100;
  if (failed) {
    // 答错 / 看答案：置 LEARNING、明天到期；已归档卡同样回炉（引擎的 failed 分支）。
    if (!card) {
      card = {
        id: nextMockId(),
        userId: user.id,
        sentenceId: sentence.id,
        mode,
        state: "NEW",
        fsrsState: "NEW",
        dueAt: now.toISOString(),
        stability: 0,
        difficulty: 0,
        reps: 0,
        lapses: 0,
        scheduledDays: 0,
        lastRating: null,
        lastReviewedAt: null,
      };
      db.reviews.push(card);
    }
    card.reps += 1;
    card.lapses = (card.lapses ?? 0) + 1;
    card.state = "LEARNING";
    card.fsrsState = "LEARNING";
    card.dueAt = new Date(now.getTime() + 86_400_000).toISOString();
    card.scheduledDays = 1;
    card.stability = 2.4;
    card.difficulty = 5.3;
    card.lastRating = rating;
    card.lastReviewedAt = now.toISOString();
    card.rating = rating;
    return card;
  }
  if (card && card.state === "LEARNING") {
    // 全对且在学习中：间隔 +2（封顶 7），间隔 ≥5 归档——「两全对 → 归档」的来源。
    const interval = Math.min(7, (card.scheduledDays || 0) + 2);
    const mastered = interval >= 5;
    card.reps += 1;
    card.scheduledDays = interval;
    card.dueAt = new Date(now.getTime() + interval * 86_400_000).toISOString();
    card.state = mastered ? "MASTERED" : "LEARNING";
    card.fsrsState = mastered ? "REVIEW" : "LEARNING";
    card.stability = mastered ? 40 : 3.2;
    card.difficulty = 5.1;
    card.lastRating = rating;
    card.lastReviewedAt = now.toISOString();
    card.rating = rating;
    return card;
  }
  if (card && card.state === "MASTERED") {
    // 已归档卡全对：保持归档，只刷新复习痕迹。
    card.reps += 1;
    card.lastRating = rating;
    card.lastReviewedAt = now.toISOString();
    card.rating = rating;
    return card;
  }
  // 新题全对保持 NEW（错才入队）；没有卡时不建卡。
  return card ?? null;
}

/**
 * 构造 REVEAL 的判分结果；不计分，摘要明确「学习中」。
 * @param sentence 句子
 * @returns GradingResult
 */
function revealResult(sentence: MockSentence): GradingResult {
  const total = sentence.blank.reduce((sum, chunkIndex) => {
    const chunk = sentence.chunks.find((item) => item.index === chunkIndex);
    return sum + (chunk?.answers[0]?.split(/\s+/).length ?? 0);
  }, 0);
  return {
    schemaVersion: 1,
    score: null,
    maxScore: 100,
    hitCount: 0,
    totalCount: total,
    annotations: [],
    summary: "已看答案，记为学习中",
  };
}

/**
 * 执行本地判分；填空与 free 都走纯函数，REVEAL 不计分。
 * @param sentence 句子
 * @param body 已校验的 attempt 请求
 * @returns GradingResult
 */
function gradeAttempt(
  sentence: MockSentence,
  body: {
    kind: "FIRST" | "RETRY" | "REVEAL";
    answer: {
      slots?: Array<{ chunkIndex: number; value: string }>;
      text?: string;
      revealed?: boolean;
    };
  },
): GradingResult {
  if (body.kind === "REVEAL") {
    return revealResult(sentence);
  }
  if (body.answer.text !== undefined && sentence.blank.length === 0) {
    return gradeFree({ sentence: sentence.zh, ref: sentence.ref, text: body.answer.text });
  }
  const slotMap = new Map((body.answer.slots ?? []).map((slot) => [slot.chunkIndex, slot.value]));
  const answers = sentence.blank.map((chunkIndex) => slotMap.get(chunkIndex) ?? "");
  return gradeCloze({
    sentence: sentence.zh,
    chunks: sentence.chunks,
    blank: sentence.blank,
    answers,
  });
}

/**
 * 构造提交响应。
 * @param body attempt 请求
 * @param sentence 句子
 * @param result 判分结果
 * @param review 复习卡
 * @param replayed 是否幂等重放
 * @param gradingId 判分 id
 * @param db mock 数据库（复习卡投影 join 句子用）
 * @returns AttemptResponse
 */
function buildAttemptResponse(
  body: {
    attemptId: string;
    sentenceId: string;
    sentenceVersionId: string;
    mode: "CLOZE" | "FREE";
    kind: "FIRST" | "RETRY" | "REVEAL";
  },
  sentence: MockSentence,
  result: GradingResult,
  review: MockReview | null,
  replayed: boolean,
  gradingId: string,
  db: MockDb,
): AttemptResponse {
  const createdAt = new Date().toISOString();
  return {
    attemptId: body.attemptId,
    sentenceId: body.sentenceId,
    sentenceVersionId: body.sentenceVersionId,
    mode: body.mode,
    kind: body.kind,
    score: result.score,
    maxScore: 100,
    result,
    grading: {
      id: gradingId,
      sequence: 1,
      grader: "LOCAL",
      normalizerVersion: "norm-1",
      rubricVersion: "rubric-1",
      createdAt,
    },
    review: reviewOrNull(review, db),
    reference: { ref: sentence.ref, note: sentence.note ?? null },
    nextAction: {
      retryRequired: result.score !== null && result.score < 100 && body.kind === "FIRST",
      canReveal: body.kind !== "REVEAL",
    },
    replayed,
  };
}

/**
 * 生成题目视图。
 * @param sentence 句子
 * @returns API 题目
 */
function practiceSentence(sentence: MockSentence): PracticeSentence {
  return toSentence(sentence) as PracticeSentence;
}

/**
 * 计算当前用户的错题行：按句子取最近一次判分，保留批注明细与「不认同」标记。
 * 错题取题（/practice/next?errors=1）与错题列表（/practice/wrong-questions）共用同一口径：
 * 最近一次全对视为已修复；最近一次为看答案（score=null）的句子保留；
 * 批注全被「不认同」的整题在 includeDisputed=false 时隐藏。
 * 行顺序跟随 latest Map 的插入序（attempts 最新在前），调用方按需再排序。
 * @param db mock 数据库
 * @param user 当前用户
 * @param includeDisputed 是否包含批注全被排除的错题
 * @returns 错题行（API 形状，含 sentenceId/mode/dueAt）
 */
function wrongQuestionItems(db: MockDb, user: MockUser, includeDisputed: boolean) {
  const disputed = new Set(
    db.appeals
      .filter((appeal) => appeal.kind === "DISPUTE" && appeal.status === "ACCEPTED")
      .map((appeal) => `${appeal.attemptId}:${appeal.annotationKey}`),
  );
  const latest = new Map<string, MockAttempt>();
  for (const attempt of db.attempts.filter((item) => item.userId === user.id)) {
    const current = latest.get(attempt.request.sentenceId);
    if (!current || attempt.createdAt > current.createdAt) {
      latest.set(attempt.request.sentenceId, attempt);
    }
  }
  const items = [];
  for (const [sentenceId, attempt] of latest) {
    const sentence = db.sentences.find((item) => item.id === sentenceId);
    if (!sentence) {
      continue;
    }
    if (attempt.response.score !== null && attempt.response.score >= 100) {
      continue;
    }
    const incorrect = attempt.response.result.annotations.filter(
      (annotation) => !annotation.correct,
    );
    const visible = includeDisputed
      ? incorrect
      : incorrect.filter(
          (annotation) => !disputed.has(`${attempt.request.attemptId}:${annotation.key}`),
        );
    if (visible.length === 0 && incorrect.length > 0) {
      continue;
    }
    const card = db.reviews.find(
      (review) =>
        review.userId === user.id &&
        review.sentenceId === sentenceId &&
        review.mode === attempt.request.mode,
    );
    const wrongCount = db.attempts.filter(
      (item) =>
        item.userId === user.id &&
        item.request.sentenceId === sentenceId &&
        item.response.score !== null &&
        item.response.score < 100,
    ).length;
    items.push({
      sentenceId,
      mode: attempt.request.mode,
      state: card?.state ?? "NEW",
      dueAt: card?.dueAt ?? new Date().toISOString(),
      lastScore: attempt.response.score,
      lastAttemptId: attempt.request.attemptId,
      wrongCount,
      tags: sentence.tags,
      zh: sentence.zh,
      annotations: visible.map((annotation) => ({
        key: annotation.key,
        tag: annotation.tag,
        message: annotation.message,
        disputed: disputed.has(`${attempt.request.attemptId}:${annotation.key}`),
      })),
    });
  }
  return items;
}

/**
 * 构造服务端账号导出（§4.11 裸 JSON 形状）：账号块 + 本人四个练习域切片。
 * 字段名与真实服务端的 DATA-MODEL §5.8–5.11 投影一致；mock attempts 的判分行按
 * 提交响应中的判分数据回放（append-only 单行）。
 * @param db mock 数据库
 * @param user 当前用户
 * @returns 导出对象（顶层块与 accountExportSchema 对齐）
 */
function buildAccountExport(db: MockDb, user: MockUser) {
  const myAttempts = db.attempts.filter((attempt) => attempt.userId === user.id);
  return {
    schemaVersion: 1,
    exportedAtUtc: new Date().toISOString(),
    account: {
      id: user.id,
      username: user.username,
      email: user.email,
      createdAtUtc: user.createdAt,
      settings: user.settings,
    },
    attempts: myAttempts.map((attempt) => ({
      id: attempt.request.attemptId,
      userId: attempt.userId,
      deviceId: null,
      sentenceId: attempt.request.sentenceId,
      sentenceVersionId: attempt.request.sentenceVersionId,
      questionVersion: 1,
      mode: attempt.request.mode,
      kind: attempt.request.kind,
      retryOfId: attempt.request.retryOfId,
      answer: attempt.request.answer,
      answerHash: "mock-answer-hash-placeholder",
      hintsUsed: attempt.request.hintsUsed,
      durationMs: attempt.request.durationMs,
      clientCreatedAt: attempt.request.clientCreatedAt ?? null,
      createdAt: attempt.createdAt,
    })),
    attemptGradings: myAttempts.map((attempt) => ({
      id: attempt.response.grading.id,
      attemptId: attempt.request.attemptId,
      sequence: attempt.response.grading.sequence,
      score: attempt.response.score,
      maxScore: 100,
      result: attempt.response.result,
      grader: attempt.response.grading.grader,
      normalizerVersion: attempt.response.grading.normalizerVersion,
      rubricVersion: attempt.response.grading.rubricVersion,
      modelSnapshot: null,
      latencyMs: null,
      promptVersionId: null,
      createdAt: attempt.response.grading.createdAt,
    })),
    appeals: db.appeals
      .filter((appeal) => appeal.userId === user.id)
      .map((appeal) => ({
        id: appeal.id,
        attemptId: appeal.attemptId,
        annotationKey: appeal.annotationKey,
        sentenceId: appeal.sentenceId,
        chunkIndex: appeal.chunkIndex,
        userId: appeal.userId,
        kind: appeal.kind,
        status: appeal.status,
        proposedAnswer: appeal.proposedAnswer,
        reason: appeal.reason,
        decision: null,
        decisionReason: appeal.decisionReason,
        decidedBy: appeal.decidedBy,
        decidedAt: appeal.decidedAt,
        modelSnapshot: null,
        promptVersionId: null,
        createdAt: appeal.createdAt,
      })),
    reviewCards: db.reviews
      .filter((review) => review.userId === user.id)
      .map((review) => ({
        id: review.id,
        userId: review.userId,
        sentenceId: review.sentenceId,
        mode: review.mode,
        state: review.state,
        fsrsState: review.fsrsState,
        dueAt: review.dueAt,
        stability: review.stability,
        difficulty: review.difficulty,
        reps: review.reps,
        lapses: review.lapses ?? 0,
        elapsedDays: 0,
        scheduledDays: review.scheduledDays ?? 0,
        lastRating: review.lastRating ?? null,
        lastReviewAt: review.lastReviewedAt ?? null,
        lastAttemptId: null,
        createdAt: review.dueAt,
      })),
  };
}

/**
 * 处理所有 mock API 请求；路径与 API.md 的 planned/implemented 端点一一对应。
 * @param path `/api` 之后的路径（含查询串）
 * @param init fetch 初始化
 * @returns 解包后的 data
 */
export async function handleMockRequest(path: string, init: RequestInit = {}): Promise<unknown> {
  await delay();
  const method = (init.method ?? "GET").toUpperCase();
  const url = new URL(path, "http://mock.yilian.local");
  const pathname = url.pathname;
  const params = url.searchParams;
  const db = getMockDb();
  const body = await readBody(init);

  if (pathname === "/auth/csrf" && method === "GET") {
    return { token: "mock-csrf-token", headerName: "X-XSRF-TOKEN", parameterName: "_csrf" };
  }

  if (pathname === "/auth/captcha-image" && method === "GET") {
    // TODO(mock): 演示数据，真实接口落地后删除——演示态不校验验证码，仅回挑战形状。
    return {
      enabled: true,
      captchaId: `mock-captcha-${Date.now()}`,
      imageBase64:
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    };
  }

  if (pathname === "/auth/login" && method === "POST") {
    const input = asObject(body);
    const username = String(input.username ?? "");
    const password = String(input.password ?? "");
    const user = db.users.find(
      (item) =>
        (item.username === username || item.email === username) &&
        item.password === password &&
        item.enabled &&
        !item.deleted,
    );
    if (!user) {
      fail(401, 40101, "用户名或密码错误");
    }
    // 启用 2FA 的账号密码步不建会话：与真实服务端同形——40305 + data 挑战载荷，
    // 第二步走 /auth/login/totp（演示态挑战 5 分钟语义由客户端提示承接）。
    if (user.totpEnabled) {
      fail(403, 40305, "需要两步验证", {
        challengeToken: `mock-totp-challenge-${user.id}`,
        expiresIn: 300,
      });
    }
    db.sessionUserId = user.id;
    user.lastLoginAt = new Date().toISOString();
    persistMockDb();
    return authResponse(user);
  }

  if (pathname === "/auth/login/totp" && method === "POST") {
    const input = asObject(body);
    const token = String(input.challengeToken ?? "");
    const code = String(input.code ?? "");
    const match = /^mock-totp-challenge-(.+)$/.exec(token);
    if (!match) {
      fail(401, 40101, "登录已过期，请重新登录");
    }
    const user = db.users.find((item) => item.id === match[1]);
    if (!user || !user.enabled || user.deleted || !user.totpEnabled) {
      fail(401, 40101, "登录已过期，请重新登录");
    }
    if (!/^\d{8}$/.test(code)) {
      fail(401, 40101, "动态验证码不正确");
    }
    // 演示态动态码口径：TOTP 部分任意 8 位数字通过；恢复码按库内明文逐一消费（一次性）。
    const recovery = user.recoveryCodes.find(
      (candidate) => !candidate.used && candidate.code === code,
    );
    if (recovery) {
      recovery.used = true;
      persistMockDb();
      const remaining = user.recoveryCodes.filter((candidate) => !candidate.used).length;
      db.sessionUserId = user.id;
      user.lastLoginAt = new Date().toISOString();
      persistMockDb();
      return { ...authResponse(user), remainingRecoveryCodes: remaining };
    }
    db.sessionUserId = user.id;
    user.lastLoginAt = new Date().toISOString();
    persistMockDb();
    return authResponse(user);
  }

  if (pathname === "/auth/refresh" && method === "POST") {
    const user = currentUser(db);
    if (!user) {
      fail(401, 40100, "请先登录");
    }
    return authResponse(user);
  }

  if (pathname === "/auth/logout" && method === "POST") {
    db.sessionUserId = null;
    persistMockDb();
    return null;
  }

  if (pathname === "/auth/me" && method === "GET") {
    return toCurrentUser(requireUser(db));
  }

  if (pathname === "/auth/register" && method === "POST") {
    const parsed = registerRequestSchema.safeParse(body);
    if (!parsed.success) {
      fail(400, 40000, parsed.error.issues[0]?.message ?? "请求参数不合法");
    }
    const input = parsed.data;
    // 邀请码与用户页邀请码区共用一份数据：未使用才放行，注册后标记已用（一码一人）。
    const invite = db.invites.find((item) => item.codePrefix === input.inviteCode);
    if (!invite || invite.used || db.inviteUsedBy) {
      fail(400, 40002, "邀请码无效或已过期");
    }
    if (db.users.some((user) => user.email === input.email)) {
      fail(409, 40901, "邮箱已被使用");
    }
    const username =
      input.username ?? input.email.split("@")[0]?.replace(/[^A-Za-z0-9._-]/g, "") ?? "learner";
    if (db.users.some((user) => user.username === username)) {
      fail(409, 40902, "用户名已被使用");
    }
    if (new TextEncoder().encode(input.password).length > 72) {
      fail(400, 40003, "密码强度不足");
    }
    if (
      input.password.toLowerCase() === username.toLowerCase() ||
      input.password.toLowerCase() === input.email.toLowerCase()
    ) {
      fail(400, 40003, "密码强度不足");
    }
    const user: MockUser = {
      id: nextMockId(),
      username,
      email: input.email,
      role: "USER",
      enabled: true,
      deleted: false,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
      disabledReason: null,
      password: input.password,
      settings: {
        timezone: "Asia/Shanghai",
        dailyGoal: 3,
        ratingStandard: "TEM8",
        desiredRetention: 0.9,
        theme: "paper",
        notificationsEnabled: false,
      },
      totpEnabled: false,
      totpSecret: null,
      recoveryCodes: [],
    };
    db.users.push(user);
    db.inviteUsedBy = user.id;
    invite.used = true;
    invite.usedBy = user.id;
    db.sessionUserId = user.id;
    persistMockDb();
    return authResponse(user);
  }

  // ---- 两步验证自助端点（与真实端点同形：演示态密钥/恢复码存明文，接口形状与 API §4.10 一致） ----
  if (pathname === "/auth/2fa/status" && method === "GET") {
    const user = requireUser(db);
    return {
      enabled: user.totpEnabled,
      enrolledAt: user.totpEnabled ? user.createdAt : null,
      remainingRecoveryCodes: user.recoveryCodes.filter((candidate) => !candidate.used).length,
    };
  }

  if (pathname === "/auth/2fa/setup" && method === "POST") {
    const user = requireUser(db);
    const input = asObject(body);
    const password = String(input.password ?? "");
    if (!password || password !== user.password) {
      fail(401, 40101, "当前密码不正确");
    }
    // 演示密钥：固定形状的 32 字符 Base32（真实服务端为 SecureRandom 20 字节 + AES-GCM 密文落库）。
    user.totpSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    persistMockDb();
    return {
      secret: user.totpSecret,
      otpauthUri:
        "otpauth://totp/Yilian:" +
        user.username +
        "?secret=" +
        user.totpSecret +
        "&issuer=Yilian&algorithm=SHA1&digits=8&period=30",
    };
  }

  if (pathname === "/auth/2fa/activate" && method === "POST") {
    const user = requireUser(db);
    const input = asObject(body);
    const code = String(input.code ?? "");
    if (!user.totpSecret) {
      fail(400, 40000, "请先完成两步验证注册（setup）");
    }
    if (!/^\d{8}$/.test(code)) {
      fail(401, 40101, "验证码不正确，请重试");
    }
    // 演示态恢复码：10 个 8 位数字（首位非零），明文随本响应展示一次。
    const codes: string[] = [];
    for (let i = 0; i < 10; i++) {
      codes.push(String(10_000_000 + Math.floor(Math.random() * 90_000_000)));
    }
    user.totpEnabled = true;
    user.recoveryCodes = codes.map((value) => ({ code: value, used: false }));
    persistMockDb();
    return { recoveryCodes: codes };
  }

  if (pathname === "/auth/2fa/disable" && method === "POST") {
    const user = requireUser(db);
    const input = asObject(body);
    const password = String(input.password ?? "");
    const code = String(input.code ?? "");
    if (!user.totpEnabled) {
      fail(400, 40000, "两步验证未开启");
    }
    if (!password || password !== user.password) {
      fail(401, 40101, "当前密码不正确");
    }
    // 演示态动态码任意 8 位数字通过（与 login/totp 同口径）。
    if (!/^\d{8}$/.test(code)) {
      fail(401, 40101, "验证码不正确，请重试");
    }
    user.totpEnabled = false;
    user.totpSecret = null;
    user.recoveryCodes = [];
    persistMockDb();
    return null;
  }

  // ---- 自助删号（真实服务端 §4.12 同形：软删 + 吊销会话 + 清 2FA；演示态没有 HttpOnly
  //      refresh Cookie，直接清 mock 会话；无自助撤销，匿名化时点=删号+30 天随回执返回） ----
  if (pathname === "/auth/delete-account" && method === "POST") {
    const user = currentUser(db);
    if (!user) {
      fail(401, 40100, "请先登录");
    }
    const input = asObject(body);
    const password = String(input.password ?? "");
    if (!password || password !== user.password) {
      fail(401, 40101, "当前密码不正确");
    }
    if (user.totpEnabled && !/^\d{8}$/.test(String(input.totpCode ?? ""))) {
      // 开启两步验证的账号必须附 8 位动态码（演示态任意 8 位数字通过，与 login/totp 同口径）。
      fail(400, 40000, "请输入两步验证动态码或恢复码");
    }
    user.deleted = true;
    user.enabled = false;
    user.totpEnabled = false;
    user.totpSecret = null;
    user.recoveryCodes = [];
    db.sessionUserId = null;
    persistMockDb();
    const now = Date.now();
    return {
      deletedAtUtc: new Date(now).toISOString(),
      anonymizeAtUtc: new Date(now + 30 * 86_400_000).toISOString(),
    };
  }

  // ---- 服务端账号数据导出（真实服务端 §4.11 同形：裸导出 JSON，非统一信封；
  //      只含本人数据，不含密码/TOTP 材料） ----
  if (pathname === "/me/export" && method === "GET") {
    const user = requireUser(db);
    return buildAccountExport(db, user);
  }

  if (pathname === "/me/settings" && method === "GET") {
    const user = requireUser(db);
    return user.settings;
  }

  if (pathname === "/me/settings" && method === "PUT") {
    const user = requireUser(db);
    const input = asObject(body);
    const next = { ...user.settings };
    if (input.timezone !== undefined) {
      const timezone = String(input.timezone);
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
      } catch {
        fail(400, 40000, "时区不合法");
      }
      next.timezone = timezone;
    }
    if (input.dailyGoal !== undefined) {
      const goal = Number(input.dailyGoal);
      if (![1, 3, 5].includes(goal)) {
        fail(400, 40000, "每日目标只能是 1、3 或 5");
      }
      next.dailyGoal = goal as 1 | 3 | 5;
    }
    if (input.ratingStandard !== undefined) {
      if (!["TEM8", "CATTI", "IELTS"].includes(String(input.ratingStandard))) {
        fail(400, 40000, "评分标准不合法");
      }
      next.ratingStandard = String(input.ratingStandard) as "TEM8" | "CATTI" | "IELTS";
    }
    if (input.desiredRetention !== undefined) {
      const retention = Number(input.desiredRetention);
      if (!Number.isFinite(retention) || retention < 0.8 || retention > 0.97) {
        fail(400, 40000, "期望保留率必须在 0.80–0.97 之间");
      }
      next.desiredRetention = retention;
    }
    if (input.theme !== undefined) {
      if (!["paper", "night"].includes(String(input.theme))) {
        fail(400, 40000, "主题不合法");
      }
      next.theme = String(input.theme) as "paper" | "night";
    }
    if (input.notificationsEnabled !== undefined) {
      next.notificationsEnabled = Boolean(input.notificationsEnabled);
    }
    user.settings = next;
    persistMockDb();
    return next;
  }

  if (pathname === "/banks" && method === "GET") {
    const user = currentUser(db);
    const keyword = (params.get("keyword") ?? "").trim().toLowerCase();
    const visibility = params.get("visibility");
    const status = params.get("status") ?? "PUBLISHED";
    const filtered = db.banks.filter((bank) => {
      if (!canAccessBank(bank, user)) {
        return false;
      }
      if (status && bank.status !== status && bank.ownerId !== user?.id && user?.role !== "ADMIN") {
        return false;
      }
      if (visibility && bank.visibility !== visibility) {
        return false;
      }
      if (keyword && !`${bank.name} ${bank.description ?? ""}`.toLowerCase().includes(keyword)) {
        return false;
      }
      return true;
    });
    const { page, size } = pagination(params);
    return paginate(filtered, page, size);
  }

  const bankDetailMatch = pathname.match(/^\/banks\/([^/]+)$/);
  if (bankDetailMatch && method === "GET") {
    const user = currentUser(db);
    const bank = db.banks.find((item) => item.id === decodeURIComponent(bankDetailMatch[1]!));
    if (!bank) {
      fail(404, 40401, "题库不存在");
    }
    if (!canAccessBank(bank, user)) {
      fail(403, 40300, "没有访问权限");
    }
    return bank;
  }

  const bankSentencesMatch = pathname.match(/^\/banks\/([^/]+)\/sentences$/);
  if (bankSentencesMatch && method === "GET") {
    const user = currentUser(db);
    const bank = db.banks.find((item) => item.id === decodeURIComponent(bankSentencesMatch[1]!));
    if (!bank) {
      fail(404, 40401, "题库不存在");
    }
    if (!canAccessBank(bank, user)) {
      fail(401, 40100, "请先登录");
    }
    const sinceVersion = Number(params.get("sinceVersion") ?? 0);
    const limit = Number(params.get("limit") ?? 100);
    if (!Number.isInteger(sinceVersion) || sinceVersion < 0 || sinceVersion > bank.version) {
      fail(400, 40005, "版本号不合法");
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
      fail(400, 40004, "分页参数不合法");
    }
    const all = db.sentences
      .filter((sentence) => sentence.bankId === bank.id && sentence.version > sinceVersion)
      .sort((a, b) => a.version - b.version);
    const items = all
      .slice(0, limit)
      .map((sentence) =>
        sentence.deleted
          ? { id: sentence.id, version: sentence.version, deleted: true }
          : toSentence(sentence),
      );
    const maxVersion = all
      .slice(0, limit)
      .reduce((max, item) => Math.max(max, item.version), sinceVersion);
    return {
      version: bank.version,
      items,
      nextSinceVersion: maxVersion,
      hasMore: all.length > limit,
    };
  }

  if (pathname === "/practice/next" && method === "GET") {
    const user = requireUser(db);
    const mode = (params.get("mode") ?? "CLOZE") as "CLOZE" | "FREE";
    if (mode !== "CLOZE" && mode !== "FREE") {
      fail(400, 40000, "练习模式不合法");
    }
    const bankId = params.get("bankId");
    const exclude = params.get("excludeSentenceId");
    // excludeIds 为逗号分隔的排除列表（下一步训练「换个题再练」使用）；旧的单题排除参数并入其中。
    const excludeList = new Set([
      ...(params.get("excludeIds") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
      ...(exclude ? [exclude] : []),
    ]);
    const tagFilter = params.get("tag");
    const now = Date.now();
    const accessible = db.sentences.filter(
      (sentence) =>
        !sentence.deleted &&
        sentence.status === "PUBLISHED" &&
        (!bankId || sentence.bankId === bankId) &&
        (!tagFilter || sentence.tags.includes(tagFilter)) &&
        canAccessBank(bankOf(db, sentence), user) &&
        !excludeList.has(sentence.id),
    );
    // 复习页「重练」会带 sentenceId 指定这一句；指定句优先级最高，忽略 bankId/tag/exclude，
    // 找不到（已删除/无权限）时退回常规取题，避免死链把练习页打成空白。
    const specifiedId = params.get("sentenceId");
    if (specifiedId) {
      const specified = db.sentences.find(
        (sentence) =>
          sentence.id === specifiedId &&
          !sentence.deleted &&
          sentence.status === "PUBLISHED" &&
          canAccessBank(bankOf(db, sentence), user),
      );
      if (specified) {
        const card = db.reviews.find(
          (review) =>
            review.userId === user.id && review.sentenceId === specified.id && review.mode === mode,
        );
        return {
          sentence: practiceSentence(specified),
          review: reviewOrNull(card ?? null, db),
          selection: card ? "MANUAL" : "NEW",
        };
      }
    }
    // 今日页「错题」chip（errors=1）：只在错题里取下一题，口径与错题列表一致
    // （最近一次判分 <100 或看答案；批注全被「不认同」的整题默认跳过）。
    // bankId/tag 是显式筛选需要尊重；mode 不过滤——错题是句子级召回，练习模式由页面当前选择决定。
    // 排序：dueAt 升序取最紧急；同 dueAt 保持「最近做错在前」（错题列表的倒序口径）。
    if (params.get("errors") === "1") {
      const errorRows = wrongQuestionItems(db, user, false)
        .map((item) => ({ item, sentence: db.sentences.find((s) => s.id === item.sentenceId) }))
        .filter(({ item, sentence }) => {
          if (!sentence || sentence.deleted || sentence.status !== "PUBLISHED") {
            return false;
          }
          if (excludeList.has(item.sentenceId)) {
            return false;
          }
          if (bankId && sentence.bankId !== bankId) {
            return false;
          }
          if (tagFilter && !sentence.tags.includes(tagFilter)) {
            return false;
          }
          return canAccessBank(bankOf(db, sentence), user);
        })
        .sort((a, b) => a.item.dueAt.localeCompare(b.item.dueAt));
      const pickedError = errorRows[0];
      if (!pickedError?.sentence) {
        return null;
      }
      const card = db.reviews.find(
        (review) =>
          review.userId === user.id &&
          review.sentenceId === pickedError.item.sentenceId &&
          review.mode === pickedError.item.mode,
      );
      return {
        sentence: practiceSentence(pickedError.sentence),
        review: reviewOrNull(card ?? null, db),
        // 不改 nextPracticeSchema：错题召回是到期召回的变体（错题就在学习队列里），沿用 DUE。
        selection: "DUE",
      };
    }
    const dueCard = db.reviews
      .filter(
        (review) =>
          review.userId === user.id &&
          review.mode === mode &&
          review.state !== "NEW" &&
          new Date(review.dueAt).getTime() <= now,
      )
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
    if (dueCard) {
      const sentence = accessible.find((item) => item.id === dueCard.sentenceId);
      if (sentence) {
        return {
          sentence: practiceSentence(sentence),
          review: toReview(dueCard, db),
          selection: "DUE",
        };
      }
    }
    const reviewedIds = new Set(
      db.reviews
        .filter((review) => review.userId === user.id && review.mode === mode)
        .filter((review) => review.state !== "NEW")
        .map((review) => review.sentenceId),
    );
    const nextSentence = accessible
      .filter((sentence) => !reviewedIds.has(sentence.id))
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (!nextSentence) {
      return null;
    }
    const card =
      db.reviews.find(
        (review) =>
          review.userId === user.id &&
          review.sentenceId === nextSentence.id &&
          review.mode === mode,
      ) ?? null;
    return {
      sentence: practiceSentence(nextSentence),
      review: reviewOrNull(card, db),
      selection: card?.state === "NEW" || !card ? "NEW" : "MANUAL",
    };
  }

  const appealMatch = pathname.match(
    /^\/practice\/attempts\/([^/]+)\/annotations\/([^/]+)\/(appeal|dispute)$/,
  );
  if (appealMatch && method === "POST") {
    const user = requireUser(db);
    const attemptId = decodeURIComponent(appealMatch[1]!);
    const annotationKey = decodeURIComponent(appealMatch[2]!);
    const kind: "APPEAL" | "DISPUTE" = appealMatch[3] === "appeal" ? "APPEAL" : "DISPUTE";
    const attempt = db.attempts.find(
      (item) => item.request.attemptId === attemptId && item.userId === user.id,
    );
    if (!attempt) {
      fail(404, 40403, "答题记录不存在");
    }
    const annotation = attempt.response.result.annotations.find(
      (item) => item.key === annotationKey,
    );
    if (!annotation) {
      fail(400, 40000, "批注不存在");
    }
    const existing = db.appeals.find(
      (item) =>
        item.attemptId === attemptId && item.annotationKey === annotationKey && item.kind === kind,
    );
    if (existing) {
      fail(409, 40900, "请求正在处理或已处理，请勿重复提交");
    }
    const input = asObject(body);
    // 申诉提交同步「AI 初裁」（真实后端调 LLM，演示层给固定意见），status 保持 PENDING
    // 等人工终审；DISPUTE 即时生效且无裁决链路。
    const createdAt = new Date().toISOString();
    const appeal = {
      id: nextMockId(),
      attemptId,
      annotationKey,
      kind,
      status: kind === "DISPUTE" ? ("ACCEPTED" as const) : ("PENDING" as const),
      proposedAnswer: typeof input.proposedAnswer === "string" ? input.proposedAnswer : null,
      reason: typeof input.reason === "string" ? input.reason : null,
      sentenceId: attempt.request.sentenceId,
      chunkIndex: annotation.chunkIndex,
      userId: user.id,
      createdAt,
      decidedBy: kind === "APPEAL" ? ("LLM" as const) : null,
      decisionVerdict: kind === "APPEAL" ? ("SUPPORT" as const) : null,
      decisionReason: kind === "APPEAL" ? "与规范答案语义等价，可以接受（演示数据）" : null,
      decidedAt: kind === "APPEAL" ? createdAt : null,
    };
    db.appeals.push(appeal);
    persistMockDb();
    return {
      appealId: appeal.id,
      status: appeal.status,
      kind,
      annotationKey,
      verdict: appeal.decisionVerdict,
      decisionReason: appeal.decisionReason,
      decidedBy: appeal.decidedBy,
      decidedAt: appeal.decidedAt,
    };
  }

  if (pathname === "/practice/attempts" && method === "POST") {
    const user = requireUser(db);
    const parsed = attemptRequestSchema.safeParse(body);
    if (!parsed.success) {
      fail(400, 40000, parsed.error.issues[0]?.message ?? "请求参数不合法");
    }
    const input = parsed.data;
    const sentence = db.sentences.find((item) => item.id === input.sentenceId);
    if (!sentence || sentence.deleted) {
      fail(404, 40402, "题目不存在");
    }
    if (String(sentence.sentenceVersionId) !== input.sentenceVersionId) {
      fail(400, 40000, "题目版本不匹配，请刷新后重试");
    }
    if (input.kind === "REVEAL" && input.answer.revealed !== true) {
      fail(400, 40000, "看答案必须标记 revealed");
    }
    if (input.kind === "RETRY") {
      const original = db.attempts.find(
        (item) =>
          item.request.attemptId === input.retryOfId &&
          item.userId === user.id &&
          item.request.sentenceId === input.sentenceId &&
          item.request.mode === input.mode,
      );
      if (!original) {
        fail(400, 40000, "改错记录必须指向同一题、同一模式的原始提交");
      }
    }
    const existing = db.attempts.find((item) => item.request.attemptId === input.attemptId);
    if (existing) {
      const sameAnswer =
        JSON.stringify(existing.request.answer) === JSON.stringify(input.answer) &&
        existing.request.sentenceId === input.sentenceId &&
        existing.request.mode === input.mode;
      if (existing.userId !== user.id || !sameAnswer) {
        fail(409, 40903, "该答题 id 已被其他内容使用");
      }
      return { ...existing.response, replayed: true };
    }

    const result = gradeAttempt(sentence, input);
    const rating = deriveRating(result.score, input.hintsUsed, input.durationMs, input.kind);
    const review = scheduleReview(db, user, sentence, input.mode, rating, result.score, input.kind);
    const response = buildAttemptResponse(input, sentence, result, review, false, nextMockId(), db);
    const attempt: MockAttempt = {
      userId: user.id,
      request: input,
      response,
      createdAt: new Date().toISOString(),
      zh: sentence.zh,
    };
    db.attempts.unshift(attempt);
    persistMockDb();
    return response;
  }

  const attemptDetailMatch = pathname.match(/^\/practice\/attempts\/([^/]+)$/);
  if (attemptDetailMatch && method === "GET") {
    const user = requireUser(db);
    const attempt = db.attempts.find(
      (item) =>
        item.request.attemptId === decodeURIComponent(attemptDetailMatch[1]!) &&
        item.userId === user.id,
    );
    if (!attempt) {
      fail(404, 40403, "答题记录不存在");
    }
    return attempt.response;
  }

  if (pathname === "/practice/wrong-questions" && method === "GET") {
    const user = requireUser(db);
    const includeDisputed = params.get("includeDisputed") === "true";
    const tag = params.get("tag");
    const bankId = params.get("bankId");
    const items = wrongQuestionItems(db, user, includeDisputed).filter((item) => {
      if (bankId) {
        const sentence = db.sentences.find((entry) => entry.id === item.sentenceId);
        if (!sentence || sentence.bankId !== bankId) {
          return false;
        }
      }
      if (tag && !item.tags.includes(tag)) {
        return false;
      }
      return true;
    });
    const { page, size } = pagination(params);
    return paginate(items, page, size);
  }

  if (pathname === "/practice/reviews" && method === "GET") {
    const user = requireUser(db);
    const state = params.get("state");
    const mode = params.get("mode");
    const dueOnly = params.get("due") === "true";
    const now = Date.now();
    const filtered = db.reviews
      .filter((review) => review.userId === user.id)
      .filter((review) => !state || review.state === state)
      .filter((review) => !mode || review.mode === mode)
      .filter((review) => !dueOnly || new Date(review.dueAt).getTime() <= now)
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    const { page, size } = pagination(params);
    const result = paginate(filtered, page, size);
    return { ...result, items: result.items.map((item) => toReview(item, db)) };
  }

  const resetReviewMatch = pathname.match(/^\/practice\/reviews\/([^/]+)\/reset$/);
  if (resetReviewMatch && method === "POST") {
    const user = requireUser(db);
    const card = db.reviews.find(
      (review) =>
        review.id === decodeURIComponent(resetReviewMatch[1]!) && review.userId === user.id,
    );
    if (!card) {
      fail(404, 40404, "复习记录不存在");
    }
    card.state = "NEW";
    card.fsrsState = "NEW";
    card.dueAt = new Date().toISOString();
    card.stability = 0;
    card.difficulty = 0;
    card.reps = 0;
    card.lapses = 0;
    card.scheduledDays = 0;
    card.lastRating = null;
    persistMockDb();
    return toReview(card, db);
  }

  if (pathname === "/practice/today" && method === "GET") {
    const user = requireUser(db);
    const timezone = user.settings.timezone;
    const today = localDateString(new Date(), timezone);
    const attempts = db.attempts.filter(
      (attempt) =>
        attempt.userId === user.id &&
        localDateString(new Date(attempt.createdAt), timezone) === today,
    );
    const scored = attempts.filter((attempt) => attempt.response.score !== null);
    const correct = scored.filter((attempt) => attempt.response.score === 100).length;
    const dueCount = db.reviews.filter(
      (review) =>
        review.userId === user.id &&
        review.state !== "MASTERED" &&
        new Date(review.dueAt).getTime() <= Date.now(),
    ).length;
    const days = new Set(
      db.attempts
        .filter((attempt) => attempt.userId === user.id)
        .map((attempt) => localDateString(new Date(attempt.createdAt), timezone)),
    );
    let streak = 0;
    const cursor = new Date();
    for (let index = 0; index < 366; index += 1) {
      const key = localDateString(cursor, timezone);
      if (days.has(key)) {
        streak += 1;
      } else if (
        index > 0 ||
        !days.has(localDateString(new Date(Date.now() - 86_400_000), timezone))
      ) {
        break;
      }
      cursor.setTime(cursor.getTime() - 86_400_000);
    }
    return {
      date: today,
      timezone,
      dueCount,
      doneCount: attempts.length,
      goal: user.settings.dailyGoal,
      correctRate: scored.length === 0 ? 0 : Math.round((correct / scored.length) * 1000) / 10,
      streakDays: streak,
    };
  }

  if (pathname === "/analytics/accuracy" && method === "GET") {
    const user = requireUser(db);
    const to = params.get("to") ?? localDateString(new Date(), user.settings.timezone);
    const from =
      params.get("from") ??
      localDateString(new Date(Date.now() - 29 * 86_400_000), user.settings.timezone);
    const attempts = db.attempts.filter(
      (attempt) => attempt.userId === user.id && inDateRange(attempt.createdAt, from, to),
    );
    const scored = attempts.filter((attempt) => attempt.response.score !== null);
    const correct = scored.filter((attempt) => attempt.response.score === 100).length;
    const average =
      scored.length === 0
        ? 0
        : scored.reduce((sum, attempt) => sum + (attempt.response.score ?? 0), 0) / scored.length;
    const byMode = (["CLOZE", "FREE"] as const).map((mode) => {
      const modeScored = scored.filter((attempt) => attempt.request.mode === mode);
      const modeCorrect = modeScored.filter((attempt) => attempt.response.score === 100).length;
      return {
        mode,
        attempts: modeScored.length,
        correctRate:
          modeScored.length === 0 ? 0 : Math.round((modeCorrect / modeScored.length) * 1000) / 10,
      };
    });
    const result: Accuracy = {
      from,
      to,
      totalAttempts: attempts.length,
      correctRate: scored.length === 0 ? 0 : Math.round((correct / scored.length) * 1000) / 10,
      averageScore: Math.round(average * 10) / 10,
      byMode,
    };
    return result;
  }

  if (pathname === "/analytics/error-tags" && method === "GET") {
    const user = requireUser(db);
    const to = params.get("to") ?? localDateString(new Date(), user.settings.timezone);
    const from =
      params.get("from") ??
      localDateString(new Date(Date.now() - 29 * 86_400_000), user.settings.timezone);
    const disputed = new Set(
      db.appeals
        .filter((appeal) => appeal.kind === "DISPUTE" && appeal.status === "ACCEPTED")
        .map((appeal) => `${appeal.attemptId}:${appeal.annotationKey}`),
    );
    const counts = new Map<string, number>();
    let total = 0;
    for (const attempt of db.attempts.filter(
      (item) => item.userId === user.id && inDateRange(item.createdAt, from, to),
    )) {
      for (const annotation of attempt.response.result.annotations) {
        if (annotation.correct) {
          continue;
        }
        if (disputed.has(`${attempt.request.attemptId}:${annotation.key}`)) {
          continue;
        }
        counts.set(annotation.tag, (counts.get(annotation.tag) ?? 0) + 1);
        total += 1;
      }
    }
    const items = [...counts.entries()]
      .map(([tag, count]) => ({
        tag,
        count,
        ratio: total === 0 ? 0 : Math.round((count / total) * 1000) / 10,
      }))
      .sort((a, b) => b.count - a.count);
    const result: ErrorTags = { from, to, items };
    return result;
  }

  return fail(404, 40400, "请求的资源不存在");
}

/**
 * 读取 mock 统计演示数据；V1 契约没有 14 天趋势与最近记录端点，这两块只在 mock 模式展示。
 * @returns 趋势与最近记录
 */
export function getMockStatsDemo(): {
  dailyTrend: Array<{ date: string; attempts: number; correctRate: number }>;
  recent: Array<{
    attemptId: string;
    sentenceId: string;
    zh: string;
    mode: "CLOZE" | "FREE";
    kind: "FIRST" | "RETRY" | "REVEAL";
    score: number | null;
    createdAt: string;
  }>;
} {
  const db = getMockDb();
  const user = currentUser(db);
  const attempts = user
    ? db.attempts.filter((attempt) => attempt.userId === user.id)
    : db.attempts.filter((attempt) => attempt.userId === "2");
  const dailyTrend = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(Date.now() - (13 - index) * 86_400_000);
    const key = localDateString(date, "Asia/Shanghai");
    const dayAttempts = attempts.filter(
      (attempt) => localDateString(new Date(attempt.createdAt), "Asia/Shanghai") === key,
    );
    const scored = dayAttempts.filter((attempt) => attempt.response.score !== null);
    const correct = scored.filter((attempt) => attempt.response.score === 100).length;
    return {
      date: key,
      attempts: dayAttempts.length,
      correctRate: scored.length === 0 ? 0 : Math.round((correct / scored.length) * 1000) / 10,
    };
  });
  const recent = [...attempts]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)
    .map((attempt) => ({
      attemptId: attempt.request.attemptId,
      sentenceId: attempt.request.sentenceId,
      zh: attempt.zh,
      mode: attempt.request.mode,
      kind: attempt.request.kind,
      score: attempt.response.score,
      createdAt: attempt.createdAt,
    }));
  return { dailyTrend, recent };
}
