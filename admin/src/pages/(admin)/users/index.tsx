import { createFileRoute } from '@tanstack/react-router';

import UsersPage from '@/features/users/users-page';

export const Route = createFileRoute('/(admin)/users/')({
  component: UsersPage,
  staticData: {
    title: '用户',
    menu: {
      icon: 'mdi:account-group-outline',
      order: 20
    }
  }
});
