import { createFileRoute } from '@tanstack/react-router';

import ErrorsPage from '@/features/errors/errors-page';

export const Route = createFileRoute('/(admin)/errors/')({
  component: ErrorsPage,
  staticData: {
    title: '异常',
    menu: {
      icon: 'mdi:alert-circle-outline',
      order: 80
    }
  }
});
