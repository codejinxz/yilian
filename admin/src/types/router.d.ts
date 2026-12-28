// oxlint-disable unicorn/require-module-specifiers
declare global {
  namespace Router {
    interface RouterContext {
      /** 页面刷新后用 refresh Cookie 恢复登录态；已持有 token 时直接返回 true。 */
      restoreSession: () => Promise<boolean>;
    }

    interface RouteIdRegistry extends Record<keyof import('@/features/router/routeTree.gen').FileRoutesById, true> {}

    interface RoutePathRegistry extends Record<keyof import('@/features/router/routeTree.gen').FileRoutesByTo, true> {}

    interface MenuExtraRegistry extends Record<import('@/features/menus/extras').ExtraKey, true> {}

    interface MenuCategoryRegistry extends Record<import('@/features/menus/menu-category').MenuCategoryKey, true> {}
  }
}

export {};
