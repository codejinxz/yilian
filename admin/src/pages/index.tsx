import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  beforeLoad: async ({ context }) => {
    if (context.isLoggedIn || (await context.restoreSession())) {
      throw redirect({ to: context.getHomeRoute() });
    }

    throw redirect({ to: '/login' });
  },
  staticData: {
    title: '译练管理端'
  }
});
