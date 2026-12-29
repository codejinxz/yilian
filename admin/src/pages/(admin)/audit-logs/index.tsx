import { createFileRoute } from '@tanstack/react-router';

import AuditLogsPage from '@/features/audit-logs/audit-logs-page';

export const Route = createFileRoute('/(admin)/audit-logs/')({
  component: AuditLogsPage,
  staticData: {
    title: '操作日志',
    menu: {
      icon: 'mdi:history',
      order: 100
    }
  }
});
