import { createFileRoute } from '@tanstack/react-router';

import SentencesPage from '@/features/sentences/sentences-page';

export const Route = createFileRoute('/(admin)/sentences/')({
  component: SentencesPage,
  staticData: {
    title: '题目',
    menu: {
      icon: 'mdi:format-quote-close',
      order: 40
    }
  }
});
