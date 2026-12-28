import { Outlet, createRootRouteWithContext, useLocation, useMatches } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import ErrorPage from './error';
import GlobalLoading from './loading';
import NotFound from './not-found';

interface RouteMatchWithStaticData {
  /** 全局文档副作用读取的路由元信息。 */
  staticData?: Router.Meta;
}

function getCurrentRouteMeta(matches: RouteMatchWithStaticData[]) {
  return matches.findLast(match => match.staticData?.i18nKey || match.staticData?.title)?.staticData ?? null;
}

const Root = () => {
  const { pathname } = useLocation();
  const matches = useMatches();
  const { t } = useTranslation();
  const routeMeta = getCurrentRouteMeta(matches);
  const documentTitle = routeMeta?.i18nKey ? t(routeMeta.i18nKey) : routeMeta?.title;

  useEffect(() => {
    if (documentTitle) {
      document.title = documentTitle;
    }
  }, [documentTitle]);

  useEffect(() => {
    globalConfig.nprogress.done();

    return () => {
      globalConfig.nprogress.start();
    };
    // 以路由路径的变化作为触发时机；回调本身不读取 pathname
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [pathname]);

  return <Outlet />;
};

export const Route = createRootRouteWithContext<Router.RouterContext>()({
  component: Root,
  notFoundComponent: NotFound,
  beforeLoad: async ({ context }) => {
    if (!context.isAuthInitialized && (await context.restoreSession())) {
      await context.initAuth();
    }
  },
  staticData: {
    title: '译练管理端'
  },
  errorComponent: ErrorPage,
  pendingComponent: GlobalLoading
});
