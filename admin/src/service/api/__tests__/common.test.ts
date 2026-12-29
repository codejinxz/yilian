import { describe, expect, it } from 'vitest';

import {
  contentStatusSchema,
  emptyToUndefined,
  idSchema,
  pageResponseSchema
} from '@/service/api/common';

describe('管理端公共 schema', () => {
  it('[AC-1] idSchema 兼容字符串与非负整数并统一输出 string', () => {
    expect(idSchema.parse('42')).toBe('42');
    expect(idSchema.parse(42)).toBe('42');
    expect(() => idSchema.parse(-1)).toThrow();
  });

  it('[AC-1] pageResponseSchema 校验分页信封字段', () => {
    const schema = pageResponseSchema(contentStatusSchema);
    const parsed = schema.parse({
      hasNext: true,
      items: ['PUBLISHED', 'RECYCLED'],
      page: 1,
      size: 10,
      total: 2,
      totalPages: 1
    });
    expect(parsed.items).toEqual(['PUBLISHED', 'RECYCLED']);
    expect(() => schema.parse({ hasNext: false, items: ['BOGUS'], page: 1, size: 10, total: 1, totalPages: 1 })).toThrow();
  });

  it('[AC-1] emptyToUndefined 去除空白并与空串统一', () => {
    expect(emptyToUndefined('  hello ')).toBe('hello');
    expect(emptyToUndefined('   ')).toBeUndefined();
    expect(emptyToUndefined('')).toBeUndefined();
  });
});
