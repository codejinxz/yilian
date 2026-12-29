import { createFileRoute } from '@tanstack/react-router';

import BanksPage from '@/features/banks/banks-page';

export const Route = createFileRoute('/(admin)/banks/')({
  component: BanksPage,
  staticData: {
    title: '题库',
    menu: {
      icon: 'mdi:bookshelf',
      order: 30
    }
  }
});
