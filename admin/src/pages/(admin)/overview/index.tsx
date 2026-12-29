import { createFileRoute } from '@tanstack/react-router';

import OverviewPage from '@/features/overview/overview-page';

export const Route = createFileRoute('/(admin)/overview/')({
  component: OverviewPage,
  staticData: {
    title: '概览',
    menu: {
      icon: 'mdi:view-dashboard-outline',
      order: 10
    }
  }
});
