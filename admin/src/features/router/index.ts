import { parseQuery, stringifyQuery } from '@skyroc/utils';
import { createRouter } from '@tanstack/react-router';

import { globalConfig } from '@/config';
import { queryClient } from '@/service/queryClient';

import { setRouter } from './router-ref';
import { routeTree } from './routeTree.gen';

/** 管理端路由实例；路由树由 `routeTree.gen.ts` 约定生成（见 TanStack Router 文件式路由）。 */
export const router = createRouter({
  context: {
    initAuth: () => Promise.resolve(null),
    logout: () => Promise.resolve(),
    getHomeRoute: () => globalConfig.defaultHome,
    homeRoute: globalConfig.defaultHome,
    isAuthInitialized: false,
    isLoggedIn: false,
    queryClient,
    restoreSession: () => Promise.resolve(false),
    userInfo: undefined
  },
  defaultPreload: 'intent',
  stringifySearch: stringifyQuery,
  parseSearch: parseQuery,
  defaultPreloadStaleTime: 0,
  defaultPendingMs: 10,
  defaultPendingMinMs: 1000,
  defaultStructuralSharing: true,
  notFoundMode: 'root',
  routeTree,
  scrollRestoration: true
});

/** 管理端路由实例的类型，供 router-ref 与类型注册复用。 */
export type RouterConfig = typeof router;

setRouter(router);

declare module '@tanstack/react-router' {
  interface Register {
    router: RouterConfig;
  }

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface StaticDataRouteOption extends Router.Meta {}
}
