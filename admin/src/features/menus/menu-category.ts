import type { AdminLayoutMenuCategory } from '@shell/layouts';

/** 管理端菜单分类：当前只有后台布局一个分类。 */
export const menuCategories = {
  admin: {
    key: 'admin',
    layout: '/(admin)'
  }
} as const satisfies Record<string, AdminLayoutMenuCategory>;

type MenuCategories = typeof menuCategories;

/** 菜单分类键，作为菜单项的 category 值。 */
export type MenuCategoryKey = keyof MenuCategories;

export const menuCategoryKeys = Object.keys(menuCategories) as MenuCategoryKey[];
