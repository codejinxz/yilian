import { createFileRoute } from '@tanstack/react-router';

import OpsPage from '@/features/ops/ops-page';

export const Route = createFileRoute('/(admin)/ops/')({
  component: OpsPage,
  staticData: {
    title: '运维',
    menu: {
      icon: 'mdi:server-outline',
      order: 90
    }
  }
});
