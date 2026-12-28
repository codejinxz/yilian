import type { MenuNodeCallback } from '@shell/layouts';

/** 菜单节点回调：当前管理端没有动态修改菜单节点的需求，固定返回空数组。 */
export const menuNodeCallback: MenuNodeCallback = () => {
  return [];
};
