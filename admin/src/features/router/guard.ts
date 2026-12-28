import { hasAuthorizedRoutePath, hasMatchedRoutePermission, normalizePath } from '@shell/layouts';
import { redirect } from '@tanstack/react-router';
import type { MakeRouteMatchUnion, ParsedLocation } from '@tanstack/react-router';

import { restoreSession } from '@/features/auth/auth-state';

/** 管理员路由守卫的上下文：路由上下文、当前地址、匹配结果与预加载标记。 */
export interface AdminRouteGuardOptions {
  context: Router.RouterContext;
  location: ParsedLocation;
  matches: MakeRouteMatchUnion[];
  preload?: boolean;
}

function getLoginRedirectSearch(location: ParsedLocation, context: Router.RouterContext) {
  const homeRoute = normalizePath(context.homeRoute || context.getHomeRoute());
  const currentPath = normalizePath(location.pathname);

  if (currentPath === homeRoute && !location.searchStr) {
    return;
  }

  return { redirect: location.href };
}

function getCurrentRoutePath(matches: MakeRouteMatchUnion[]) {
  const currentMatch = matches.at(-1);

  if (!currentMatch) {
    return null;
  }

  return normalizePath(currentMatch.fullPath);
}

function getMatchedRouteHref(matches: MakeRouteMatchUnion[]) {
  return matches.findLast(match => match.staticData?.href)?.staticData?.href || null;
}

function getRouteSwitchFallbackPath(context: Router.RouterContext, currentRoutePath: string | null) {
  const homeRoute = normalizePath(context.homeRoute || context.getHomeRoute());

  if (currentRoutePath !== homeRoute) {
    return homeRoute;
  }

  return '/404';
}

async function resolveUserInfo(context: Router.RouterContext) {
  if (context.isAuthInitialized && context.userInfo) {
    return context.userInfo;
  }

  return context.initAuth();
}

/** 可进入管理端的角色，与 .env 的 VITE_STATIC_SUPER_ROLE 同源。 */
const ADMIN_ROLE = import.meta.env.VITE_STATIC_SUPER_ROLE;

async function guardResolvedUserInfo(options: AdminRouteGuardOptions, userInfo: Api.Auth.UserInfo | null) {
  const { context, location, matches, preload } = options;

  if (!userInfo) {
    // 等登出走完再跳：/login 的守卫会重新读 token，没清完就跳过去会被当成还登录着。
    await context.logout();

    throw redirect({ to: '/login', search: getLoginRedirectSearch(location, context) });
  }

  // 管理端只对管理员开放；这是界面分流，真正的权限边界在服务端（/api/admin/** 要求 ROLE_ADMIN）
  if (!userInfo.roles.includes(ADMIN_ROLE)) {
    throw redirect({ to: '/403' });
  }

  if (import.meta.env.VITE_AUTH_ROUTE_MODE === 'static' && !hasMatchedRoutePermission(matches, userInfo)) {
    throw redirect({ to: '/403' });
  }

  const currentRoutePath = getCurrentRoutePath(matches);

  if (currentRoutePath && !hasAuthorizedRoutePath(currentRoutePath, userInfo)) {
    throw redirect({ to: '/403' });
  }

  const href = getMatchedRouteHref(matches);

  if (href && !preload) {
    window.open(href, '_blank', 'noopener,noreferrer');

    throw redirect({ to: getRouteSwitchFallbackPath(context, currentRoutePath), replace: true });
  }
}

/**
 * 管理员路由守卫：未登录先尝试恢复会话，再解析用户并校验管理员角色。
 * @param options 路由守卫上下文
 * @throws redirect 未登录或角色无权限时跳转登录页 / 403
 */
export async function guardAdminRoute(options: AdminRouteGuardOptions) {
  const { context, location } = options;

  // 页面刷新后内存里没有 token：先用 refresh Cookie 恢复一次，再判断是否已登录
  const loggedIn = context.isLoggedIn || (await restoreSession());

  if (!loggedIn) {
    throw redirect({ to: '/login', search: getLoginRedirectSearch(location, context) });
  }

  const userInfo = await resolveUserInfo(context);

  await guardResolvedUserInfo(options, userInfo);
}
