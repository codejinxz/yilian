import { describe, expect, it } from 'vitest';

import { type GenPromptInput, buildGenPrompt, validatePastedGeneration } from '../gen';

const baseInput: GenPromptInput = {
  count: '20',
  extra: '',
  levelId: 'CET4',
  levelLabel: '四级',
  tags: [],
  target: ''
};

function validItem(overrides: Record<string, unknown> = {}) {
  return {
    blank: [1],
    chunks: [
      { answers: ['As living standards improve'], zh: '随着生活水平提高' },
      { answers: ['people pay more attention to health'], zh: '人们更关注健康' }
    ],
    level: 'CET4',
    note: '注意主谓一致与短语搭配，pay attention to 后接名词。',
    ref: 'As living standards improve, people pay more attention to health.',
    tags: ['搭配'],
    zh: '随着生活水平提高，人们更关注健康。',
    ...overrides
  };
}

/** 单条校验：只关心第一行的结果，避免多条数据互相触发重复判定。 */
function validateOne(item: unknown) {
  return validatePastedGeneration(JSON.stringify([item])).rows[0];
}

describe('出题页纯函数', () => {
  it('[AC-6] buildGenPrompt 使用默认目标与不限考点，并写入难度、数量与 JSON 结构', () => {
    const prompt = buildGenPrompt({
      ...baseInput,
      count: '10',
      levelId: 'CET6',
      levelLabel: '六级',
      target: '   '
    });

    expect(prompt).toContain('请生成 10 道「中译英」练习题，用于「通用中译英练习」，难度对应 六级。');
    expect(prompt).toContain('6. 只考这些考点：不限。');
    expect(prompt).not.toContain('8. 补充要求');
    expect(prompt).toContain('"level": "CET6"');
    expect(prompt).toContain('严格输出 JSON 数组，不要 Markdown 代码块，不要解释。');
    expect(prompt).toContain('blank 的每个下标都能在 chunks 里找到。');
  });

  it('[AC-6] buildGenPrompt 拼接多考点、裁剪目标与补充要求，并保留补充要求编号', () => {
    const prompt = buildGenPrompt({
      ...baseInput,
      extra: ' 偏商务场景，句子短一点 ',
      tags: ['时态', '搭配'],
      target: ' 出国旅游 '
    });

    expect(prompt).toContain('用于「出国旅游」');
    expect(prompt).toContain('6. 只考这些考点：时态、搭配。');
    expect(prompt).toContain('8. 补充要求：偏商务场景，句子短一点\n');
    expect(prompt.indexOf('7. 严格输出')).toBeLessThan(prompt.indexOf('8. 补充要求'));
    expect(prompt.indexOf('8. 补充要求')).toBeLessThan(prompt.indexOf('\nJSON 结构：'));

    const withoutExtra = buildGenPrompt({ ...baseInput, extra: '   ', tags: ['从句'] });
    expect(withoutExtra).toContain('6. 只考这些考点：从句。');
    expect(withoutExtra).not.toContain('8. 补充要求');
  });

  it('[AC-6] validatePastedGeneration 空输入与非法 JSON 返回单行错误', () => {
    const empty = validatePastedGeneration('  \n ');
    expect(empty.valid).toEqual([]);
    expect(empty.rows).toEqual([
      { note: '', ok: false, row: 1, why: '先粘贴 AI 返回的 JSON', zh: '—' }
    ]);

    const broken = validatePastedGeneration('{oops');
    expect(broken.valid).toEqual([]);
    expect(broken.rows).toHaveLength(1);
    expect(broken.rows[0]).toMatchObject({ note: '', ok: false, row: 1, zh: '—' });
    expect(broken.rows[0]?.why.startsWith('JSON 解析失败：')).toBe(true);
  });

  it('[AC-6] validatePastedGeneration 支持数组、questions 包装、单对象与代码块围栏', () => {
    const item = validItem();
    const cases = [
      JSON.stringify([item]),
      JSON.stringify({ questions: [item] }),
      JSON.stringify(item),
      `\`\`\`json\n${JSON.stringify([item])}\n\`\`\``
    ];

    for (const raw of cases) {
      const result = validatePastedGeneration(raw);
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toEqual({
        note: item.note,
        ok: true,
        row: 1,
        why: '',
        zh: item.zh
      });
      expect(result.valid).toEqual([item]);
    }
  });

  it('[AC-6] validatePastedGeneration 逐项校验中文、ref、解析、chunks、answers、blank 与拼接一致性', () => {
    expect(validateOne(validItem({ zh: '太短' }))).toMatchObject({ ok: false, why: '中文过短' });
    expect(validateOne(validItem({ ref: '' }))).toMatchObject({ ok: false, why: '缺 ref' });
    expect(validateOne(validItem({ note: '太短' }))).toMatchObject({ ok: false, why: '缺解析' });
    expect(validateOne(validItem({ blank: [], chunks: [] }))).toMatchObject({
      ok: false,
      why: 'chunks 为空'
    });

    const missingAnswers = validateOne(
      validItem({ blank: [0], chunks: [{ answers: [], zh: '整句' }] })
    );
    expect(missingAnswers?.ok).toBe(false);
    expect(missingAnswers?.why).toContain('第 1 块缺 answers');

    const blankOutOfRange = validateOne(validItem({ blank: [-1, 2] }));
    expect(blankOutOfRange?.ok).toBe(false);
    expect(blankOutOfRange?.why).toMatch(/blank 下标越界/);

    const blankNotNumber = validateOne(validItem({ blank: ['1'] }));
    expect(blankNotNumber?.ok).toBe(false);
    expect(blankNotNumber?.why).toMatch(/blank 下标越界/);

    const mismatch = validateOne(validItem({ ref: 'A completely different reference sentence.' }));
    expect(mismatch).toMatchObject({ ok: false, why: 'chunks 拼接与 ref 不一致' });

    const multipleErrors = validateOne(
      validItem({ blank: [], chunks: [], note: '', ref: '', zh: '短' })
    );
    expect(multipleErrors).toMatchObject({
      ok: false,
      why: '中文过短；缺 ref；缺解析；chunks 为空'
    });
  });

  it('[AC-6] validatePastedGeneration 归一化大小写与标点后识别重复行', () => {
    const first = validItem();
    const duplicate = validItem({
      chunks: [
        { answers: ['As living standards improve'], zh: '随着生活水平提高' },
        { answers: ['PEOPLE PAY MORE ATTENTION TO HEALTH!'], zh: '人们更关注健康' }
      ],
      ref: 'as living standards improve people pay more attention to health'
    });
    const result = validatePastedGeneration(JSON.stringify([first, duplicate]));

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ ok: true, row: 1, why: '' });
    expect(result.rows[1]).toMatchObject({ ok: false, row: 2, why: '与前面的行重复' });
    expect(result.valid).toEqual([first]);
  });

  it('[AC-6] validatePastedGeneration 非对象项报不是对象，并保留每行原始中文与解析', () => {
    const item = validItem();
    const result = validatePastedGeneration(JSON.stringify([42, null, item]));

    expect(result.rows).toHaveLength(3);
    expect(result.rows[0]).toEqual({ note: '', ok: false, row: 1, why: '不是对象', zh: '—' });
    expect(result.rows[1]).toEqual({ note: '', ok: false, row: 2, why: '不是对象', zh: '—' });
    expect(result.rows[2]).toEqual({
      note: item.note,
      ok: true,
      row: 3,
      why: '',
      zh: item.zh
    });
    expect(result.valid).toEqual([item]);
  });
});
