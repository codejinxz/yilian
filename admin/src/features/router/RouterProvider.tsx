import { RouterProvider as TanStackRouterProvider } from '@tanstack/react-router';

import { restoreSession } from '../auth/auth-state';
import { useAuth } from '../auth/use-auth';

import { router } from '.';

const RouterProvider = memo(() => {
  const { getHomeRoute, homeRoute, initAuth, isAuthInitialized, isLoggedIn, logout, userInfo } = useAuth();

  return (
    <TanStackRouterProvider
      context={{
        initAuth,
        isAuthInitialized,
        isLoggedIn,
        userInfo,
        logout,
        getHomeRoute,
        homeRoute,
        restoreSession
      }}
      router={router}
    />
  );
});

export default RouterProvider;
