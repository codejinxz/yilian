import { createFileRoute } from '@tanstack/react-router';

import GenerationPage from '@/features/generation/generation-page';

export const Route = createFileRoute('/(admin)/generation/')({
  component: GenerationPage,
  staticData: {
    title: '出题',
    menu: {
      icon: 'mdi:lightbulb-on-outline',
      order: 70
    }
  }
});
