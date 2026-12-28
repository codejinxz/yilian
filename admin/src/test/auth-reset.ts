import { applyAccessToken } from '@/features/auth/auth-state';

/** 把认证模块的内存态复位：清掉 token，并解除冷启动恢复的失败缓存。 */
export function resetAuthState(): void {
  applyAccessToken('reset-placeholder');
  applyAccessToken(null);
}
