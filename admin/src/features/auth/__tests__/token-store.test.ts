import { describe, expect, it } from 'vitest';

import { getAccessToken, setAccessToken } from '@/features/auth/token-store';

describe('access token 存储', () => {
  it('[AC-2] token 只存内存：写入后 localStorage 与 sessionStorage 都找不到它', () => {
    setAccessToken('access-token-value');

    expect(getAccessToken()).toBe('access-token-value');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).not.toContain('access-token-value');

    setAccessToken(null);

    expect(getAccessToken()).toBeNull();
  });
});
