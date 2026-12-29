import { describe, expect, it } from 'vitest';

import {
  actionLabel,
  formatDateTime,
  levelLabel,
  relativeTimeLabel,
  statusTagColor,
  timeRangeParams
} from '@/features/admin-shared/format';

describe('管理端共享格式化工具', () => {
  it('[AC-1] 难度与动作标签支持已知值与未知值透出', () => {
    expect(levelLabel('CET4')).toBe('四级');
    expect(levelLabel(null)).toBe('—');
    expect(levelLabel('NEW_LEVEL')).toBe('NEW_LEVEL');
    expect(actionLabel('RESET_2FA')).toBe('重置两步验证');
    expect(actionLabel('OPS_REVOKE_SESSION')).toBe('吊销会话');
    expect(actionLabel('UNKNOWN_ACTION')).toBe('UNKNOWN_ACTION');
  });

  it('[AC-1] 相对时间与日期时间格式化对无效输入返回占位', () => {
    expect(relativeTimeLabel('not-a-date')).toBe('—');
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('not-a-date')).toBe('—');
    expect(formatDateTime('2026-12-28T01:02:03Z')).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/u);
  });

  it('[AC-1] 时间范围按保留天数生成 YYYY-MM-DD 的 from/to', () => {
    const today = timeRangeParams('today');
    expect(today.from).toBe(today.to);
    const all = timeRangeParams('all', 30);
    expect(all.from).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(all.to).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(new Date(all.to).getTime() - new Date(all.from).getTime()).toBeGreaterThanOrEqual(28 * 86_400_000);
  });

  it('[AC-1] 状态色映射覆盖成功/失败/进行中/中性', () => {
    expect(statusTagColor('PUBLISHED')).toBe('success');
    expect(statusTagColor('FAILED')).toBe('error');
    expect(statusTagColor('PENDING')).toBe('warning');
    expect(statusTagColor('CUSTOM')).toBe('default');
  });
});
