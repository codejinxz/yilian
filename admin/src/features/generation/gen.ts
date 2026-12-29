/**
 * 出题页的纯函数：Prompt 模板拼装与粘贴 JSON 的前端校验。
 * 只做字符串拼装与结构校验，不调用模型，也不访问网络。
 */

/** 生成 Prompt 的输入。 */
export interface GenPromptInput {
  /** 句数（字符串，直接写入模板） */
  count: string;
  /** 补充要求 */
  extra: string;
  /** 难度 id */
  levelId: string;
  /** 难度展示名 */
  levelLabel: string;
  /** 已选考点；空数组表示不限 */
  tags: string[];
  /** 目标 / 场景，如「大学生英语四级」 */
  target: string;
}

/**
 * 拼装出题 Prompt。
 * @param input 出题需求
 * @returns 完整 Prompt 文本
 */
export function buildGenPrompt(input: GenPromptInput): string {
  const target = input.target.trim() || '通用中译英练习';
  const tags = input.tags.length > 0 ? input.tags.join('、') : '不限';
  const extra = input.extra.trim();

  return `你是一位英语教学与测试专家。请生成 ${input.count} 道「中译英」练习题，用于「${target}」，难度对应 ${input.levelLabel}。

要求：
1. 中文原句 15–40 字，语域贴近该场景；必须是原创句，不要复制任何真题、教材或网站原文。
2. 每句给出参考译文，英文自然地道，不要中式表达。
3. 把英文译文切成 3–6 个语块（chunk），每个语块给 1–3 种可接受译法。
4. 每句给 1–2 句中文解析（note），说明考点与易错点，不要复述译文。
5. 每句挑 1–2 个语块挖空，写进 blank 数组，下标从 0 开始。
6. 只考这些考点：${tags}。
7. 严格输出 JSON 数组，不要 Markdown 代码块，不要解释。
${extra ? `8. 补充要求：${extra}\n` : ''}
JSON 结构：
[
  {
    "zh": "中文原句",
    "ref": "Reference English translation.",
    "note": "中文解析，说明考点与易错点。",
    "chunks": [
      { "zh": "中文语块", "answers": ["English chunk", "alternative"] }
    ],
    "blank": [1],
    "tags": ["搭配"],
    "level": "${input.levelId}"
  }
]

自检（必须全部满足）：
- 每个 chunk 的 answers[0] 按顺序用空格拼接，去掉标点后必须等于 ref。
- blank 的每个下标都能在 chunks 里找到。
- note 不少于 20 字，不能只写「注意搭配」这类空话。
- 英文里不要出现中文标点。`;
}

/**
 * 宽松归一：转小写并只保留字母数字，用于 chunks 拼接结果与 ref 的比对。
 * @param value 待归一的任意值
 * @returns 归一化后的文本
 */
function normLoose(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** 单行校验结果。 */
export interface GenRowResult {
  note: string;
  ok: boolean;
  row: number;
  /** 全部错误；为空表示通过。 */
  why: string;
  zh: string;
}

/** 校验输出：逐行结果与可导入的合法条目。 */
export interface GenValidation {
  rows: GenRowResult[];
  valid: Array<Record<string, unknown>>;
}

/**
 * 解析粘贴内容：支持数组、{questions: []} 包装与单对象，并去掉 Markdown 代码围栏。
 * @param raw 粘贴的原始文本
 * @returns 条目列表；失败时 error 为单行提示文案
 */
function parseGenerationItems(raw: string): { error: string | null; items: unknown[] } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { error: '先粘贴 AI 返回的 JSON', items: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  } catch (error) {
    return {
      error: `JSON 解析失败：${error instanceof Error ? error.message : '格式不正确'}`,
      items: []
    };
  }
  if (Array.isArray(parsed)) {
    return { error: null, items: parsed };
  }
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    Array.isArray((parsed as { questions?: unknown }).questions)
  ) {
    return { error: null, items: (parsed as { questions: unknown[] }).questions };
  }
  return { error: null, items: [parsed] };
}

/**
 * 取某个语块的 answers 数组；非对象或缺 answers 按空数组处理。
 * @param chunk 原始语块
 * @returns answers 数组
 */
function chunkAnswers(chunk: unknown): unknown[] {
  if (
    typeof chunk === 'object' &&
    chunk !== null &&
    Array.isArray((chunk as Record<string, unknown>).answers)
  ) {
    return (chunk as Record<string, unknown>).answers as unknown[];
  }
  return [];
}

/**
 * 校验单条对象的字段：中文长度、ref、解析、chunks、answers、blank 与拼接一致性。
 * @param record 待校验对象
 * @returns 按固定顺序收集的错误列表
 */
function collectContentErrors(record: Record<string, unknown>): string[] {
  const errors: string[] = [];
  const zh = typeof record.zh === 'string' ? record.zh : '';
  const ref = typeof record.ref === 'string' ? record.ref : '';
  const note = typeof record.note === 'string' ? record.note : '';
  const chunks = Array.isArray(record.chunks) ? record.chunks : [];
  const blank = Array.isArray(record.blank) ? record.blank : [];

  if (zh.length < 4) {
    errors.push('中文过短');
  }
  if (!ref) {
    errors.push('缺 ref');
  }
  if (note.length < 6) {
    errors.push('缺解析');
  }
  if (chunks.length === 0) {
    errors.push('chunks 为空');
  } else {
    chunks.forEach((chunk, chunkIndex) => {
      if (chunkAnswers(chunk).length === 0) {
        errors.push(`第 ${chunkIndex + 1} 块缺 answers`);
      }
    });
  }
  blank.forEach(value => {
    if (typeof value !== 'number' || value < 0 || value >= chunks.length) {
      errors.push('blank 下标越界');
    }
  });
  if (ref && chunks.length > 0) {
    const concat = chunks.map(chunk => String(chunkAnswers(chunk)[0] ?? '')).join(' ');
    if (normLoose(concat) !== normLoose(ref)) {
      errors.push('chunks 拼接与 ref 不一致');
    }
  }
  return errors;
}

/**
 * 校验单条数据，并在首次出现的合法指纹上做重复判定。
 * @param item 待校验条目
 * @param rowNo 从 1 开始的行号
 * @param seen 已出现的中文 + 译文指纹集合
 * @returns 行结果与可导入对象；不通过时 validRecord 为 null
 */
function validateGenerationItem(
  item: unknown,
  rowNo: number,
  seen: Set<string>
): { rowResult: GenRowResult; validRecord: Record<string, unknown> | null } {
  const errors: string[] = [];
  let record: Record<string, unknown> | null = null;

  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    errors.push('不是对象');
  } else {
    record = item as Record<string, unknown>;
    errors.push(...collectContentErrors(record));
    const zh = typeof record.zh === 'string' ? record.zh : '';
    const ref = typeof record.ref === 'string' ? record.ref : '';
    if (zh && ref) {
      const fingerprint = `${normLoose(zh)}|${normLoose(ref)}`;
      if (seen.has(fingerprint)) {
        errors.push('与前面的行重复');
      } else {
        seen.add(fingerprint);
      }
    }
  }

  const safeRecord =
    typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : {};
  const ok = errors.length === 0;
  return {
    rowResult: {
      note: typeof safeRecord.note === 'string' ? safeRecord.note : '',
      ok,
      row: rowNo,
      why: errors.join('；'),
      zh: typeof safeRecord.zh === 'string' ? safeRecord.zh : '—'
    },
    validRecord: ok ? record : null
  };
}

/**
 * 校验粘贴的 JSON 数组；规则包括中文过短、缺 ref、缺解析、chunks 为空、
 * 缺 answers、blank 越界、chunks 拼接与 ref 不一致以及行内重复。
 * @param raw 粘贴的原始文本
 * @returns 校验结果；解析失败时返回单行错误
 */
export function validatePastedGeneration(raw: string): GenValidation {
  const parsed = parseGenerationItems(raw);
  if (parsed.error) {
    return {
      rows: [{ note: '', ok: false, row: 1, why: parsed.error, zh: '—' }],
      valid: []
    };
  }

  const valid: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();
  const rows = parsed.items.map((item, index) => {
    const validated = validateGenerationItem(item, index + 1, seen);
    if (validated.validRecord) {
      valid.push(validated.validRecord);
    }
    return validated.rowResult;
  });
  return { rows, valid };
}
