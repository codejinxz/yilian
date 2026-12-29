import { createFileRoute } from '@tanstack/react-router';

import ModelsPage from '@/features/models/models-page';

export const Route = createFileRoute('/(admin)/models/')({
  component: ModelsPage,
  staticData: {
    title: '模型',
    menu: {
      icon: 'mdi:robot-outline',
      order: 60
    }
  }
});
