import { fetchLogout } from '@/service/api';

/**
 * 退出登录：先让后端吊销全部 refresh 会话，再清本地状态。
 * 顺序不能反——先清了 token，登出请求就带不上 Authorization。后端已判定会话失效或不可达时同样继续清理，
 * 保证本地一定回到匿名态。
 * @param clearLocal 清本地态：内存 token、查询缓存与菜单；当前标签页会被写回本地缓存
 */
export async function logoutRemoteFirst(clearLocal: () => void): Promise<void> {
  await fetchLogout().catch(() => undefined);

  clearLocal();
}
