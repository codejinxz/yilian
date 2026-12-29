import { createFileRoute } from '@tanstack/react-router';

import AppealsPage from '@/features/appeals/appeals-page';

export const Route = createFileRoute('/(admin)/appeals/')({
  component: AppealsPage,
  staticData: {
    title: '申诉',
    menu: {
      icon: 'mdi:gavel',
      order: 50
    }
  }
});
