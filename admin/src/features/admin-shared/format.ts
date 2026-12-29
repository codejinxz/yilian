import dayjs from 'dayjs';

/** 难度选项。 */
export const LEVELS: Array<{ id: string; label: string }> = [
  { id: 'CET4', label: '四级' },
  { id: 'CET6', label: '六级' },
  { id: 'TEM4', label: '专四' },
  { id: 'TEM8', label: '专八' },
  { id: 'CATTI', label: 'CATTI' },
  { id: 'IELTS', label: '雅思' },
  { id: 'TOEFL', label: '托福' },
  { id: 'CUSTOM', label: '自建' }
];

/** 「自建」是保留难度，不允许删除。 */
export const RESERVED_LEVEL_ID = 'CUSTOM';

/**
 * 查难度中文名；未知 id 原样返回，避免导入数据里的新难度显示为空。
 * @param id 难度 id
 * @returns 可展示的难度名
 */
export function levelLabel(id: string | null | undefined): string {
  if (!id) {
    return '—';
  }
  return LEVELS.find(level => level.id === id)?.label ?? id;
}

/** AI 出题表单的考点目录。 */
export const GEN_TAGS = ['时态', '搭配', '倒装', '从句', '非谓语', '虚拟语气'] as const;

/** 出题页示例生成使用的演示模型名，不调用真实模型。 */
export const MOCK_GEN_MODEL_LABEL = 'DeepSeek · deepseek-chat';

/** 操作日志动作码中文名；含历史动作码与新动作码，未知动作码原样透出。 */
export const ACTION_LABELS: Record<string, string> = {
  LOGIN: '登录',
  LOGOUT: '退出登录',
  PASSWORD_CHANGE: '修改密码',
  SETTINGS_UPDATE: '更新设置',
  USER_DISABLE: '停用账号',
  USER_ENABLE: '恢复账号',
  USER_DELETE: '删除账号',
  USER_STATUS_CHANGE: '变更用户状态',
  ROLE_CHANGE: '变更角色',
  USER_ROLE_CHANGE: '变更用户角色',
  VIEW_ATTEMPT_RAW: '查看作答',
  RESET_PASSWORD: '重置密码',
  RESET_2FA: '重置两步验证',
  EXPORT_USER_DATA: '导出数据',
  ADMIN_EXPORT_USER_DATA: '导出用户数据',
  INVITE_CREATE: '生成邀请码',
  BANK_CREATE: '新建题库',
  BANK_UPDATE: '更新题库',
  BANK_DELETE: '删除题库',
  SENTENCE_UPDATE: '编辑题目',
  SENTENCE_STATUS: '变更题目状态',
  SENTENCE_DISABLE: '停用题目',
  SENTENCE_BULK_STATUS: '批量变更题目状态',
  SENTENCE_BULK_MOVE: '批量移动题目',
  IMPORT_PREVIEW: '预览导入',
  IMPORT_COMMIT: '提交导入',
  IMPORT_ROLLBACK: '回滚导入',
  GENERATION_IMPORT: '生成导入',
  LLM_CONFIG_UPDATE: '更新 LLM 配置',
  MODEL_CONFIG_UPDATE: '更新模型配置',
  MODEL_TOGGLE: '启停模型',
  PROMPT_REGISTER: '登记 Prompt',
  PROMPT_ACTIVATE: '激活 Prompt',
  PROMPT_UPDATE: '更新 Prompt',
  SESSION_REVOKE: '吊销会话',
  OPS_REVOKE_SESSION: '吊销会话',
  APPEAL_DECIDE: '申诉终审'
};

/**
 * 查动作中文名；未知动作码原样返回，保证新动作可见。
 * @param action 动作码
 * @returns 可展示的动作名
 */
export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

/** 内容生命周期状态中文标签。 */
export const CONTENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  DISABLED: '已停用',
  RECYCLED: '回收站',
  ARCHIVED: '已归档'
};

/** 导入批次状态中文标签。 */
export const IMPORT_STATUS_LABELS: Record<string, string> = {
  PREVIEWING: '预览中',
  PREVIEWED: '待提交',
  COMMITTING: '提交中',
  COMMITTED: '已提交',
  FAILED: '失败',
  ROLLED_BACK: '已回滚',
  EXPIRED: '已过期'
};

/** 导入行状态中文标签。 */
export const IMPORT_ROW_STATUS_LABELS: Record<string, string> = {
  VALID: '通过',
  INVALID: '未通过',
  IMPORTED: '已入库',
  SKIPPED: '跳过'
};

/** 异常日志模块选项（含全部）。 */
export const MODULE_OPTIONS = ['account', 'content', 'practice', 'ai', 'admin', 'analytics', 'system'] as const;

const DAY_MS = 86_400_000;

/**
 * 相对今天的日期描述：今天 / 昨天 / N 天前。
 * @param iso ISO 时间
 * @returns 可直接展示的相对日期
 */
function dayStart(value: number): number {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function relativeDayLabel(iso: string): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) {
    return '—';
  }
  const diff = Math.round((dayStart(Date.now()) - dayStart(time)) / DAY_MS);
  if (diff <= 0) {
    return '今天';
  }
  if (diff === 1) {
    return '昨天';
  }
  return `${diff} 天前`;
}

/**
 * 相对今天的日期 + 时间；用于日志与活动流的时间列。
 * @param iso ISO 时间
 * @returns 例如「今天 14:20」「3 天前 09:12」
 */
export function relativeTimeLabel(iso: string): string {
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) {
    return '—';
  }
  const clock = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  return `${relativeDayLabel(iso)} ${clock}`;
}

/**
 * 把 ISO 时间格式化为本地日期时间。
 * @param iso ISO 时间
 * @returns 本地时区的 YYYY-MM-DD HH:mm:ss；无效时间返回 —
 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const value = dayjs(iso);
  return value.isValid() ? value.format('YYYY-MM-DD HH:mm:ss') : '—';
}

/** 时间范围筛选值。 */
export type TimeRangeValue = '7d' | '30d' | 'all' | 'today';

/** 时间范围筛选选项。 */
export const TIME_RANGE_OPTIONS: Array<{ label: string; value: TimeRangeValue }> = [
  { label: '全部时间', value: 'all' },
  { label: '今天', value: 'today' },
  { label: '近 7 天', value: '7d' },
  { label: '近 30 天', value: '30d' }
];

/**
 * 把时间范围转成 YYYY-MM-DD 的 from/to。
 * 「全部」显式给出保留期窗口，避免后端缺省兜底与页面语义不符。
 * @param range 时间范围
 * @param allWindowDays 「全部」对应的保留期天数（审计 365、异常 30）
 * @returns 日期筛选参数
 */
function toDateText(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function rangeDays(range: TimeRangeValue, allWindowDays: number): number {
  if (range === 'today') {
    return 0;
  }
  if (range === '7d') {
    return 6;
  }
  if (range === '30d') {
    return 29;
  }
  return allWindowDays - 1;
}

export function timeRangeParams(range: TimeRangeValue, allWindowDays = 30): { from: string; to: string } {
  const now = new Date();
  const days = rangeDays(range, allWindowDays);
  const from = new Date(now.getTime() - days * DAY_MS);
  return { from: toDateText(from), to: toDateText(now) };
}

/**
 * 返回 Ant Design Tag 的语义色。
 * @param status 状态码或结果码
 * @returns Tag color 值
 */
export function statusTagColor(status: string): 'default' | 'error' | 'success' | 'warning' {
  if (
    status === 'PUBLISHED' ||
    status === 'COMMITTED' ||
    status === 'SUCCESS' ||
    status === 'ACCEPTED' ||
    status === 'OK' ||
    status === 'ACTIVE'
  ) {
    return 'success';
  }
  if (
    status === 'RECYCLED' ||
    status === 'DISABLED' ||
    status === 'FAILURE' ||
    status === 'FAILED' ||
    status === 'REJECTED' ||
    status === 'EXCEEDED'
  ) {
    return 'error';
  }
  if (
    status === 'DRAFT' ||
    status === 'PENDING' ||
    status === 'PREVIEWING' ||
    status === 'PREVIEWED' ||
    status === 'COMMITTING' ||
    status === 'WARN'
  ) {
    return 'warning';
  }
  return 'default';
}
