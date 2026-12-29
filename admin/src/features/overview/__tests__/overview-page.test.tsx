import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formatDateTime, relativeTimeLabel } from '@/features/admin-shared/format';
import OverviewPage from '@/features/overview/overview-page';
import { request } from '@/service/request';

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigateMock }));
vi.mock('@/service/request', () => ({ request: vi.fn() }));

const mockedRequest = vi.mocked(request);

function overviewData(overrides: Record<string, unknown> = {}) {
  return {
    active7d: [
      { count: 3, date: '2026-12-23' },
      { count: 0, date: '2026-12-24' },
      { count: 5, date: '2026-12-25' },
      { count: 2, date: '2026-12-26' },
      { count: 4, date: '2026-12-27' },
      { count: 1, date: '2026-12-28' },
      { count: 6, date: '2026-12-29' }
    ],
    activity: [
      { at: '2026-12-27T05:30:00Z', id: 'act-1', what: '完成 12 句练习', who: 'learner' }
    ],
    metrics: {
      activeToday: 17,
      estimatedCost: 28.46,
      totalAttempts: 4321,
      totalUsers: 128
    },
    todos: [
      {
        href: '/admin?tab=banks',
        id: 'import',
        meta: '最近 10 分钟前有 2 个批次',
        title: '2 个导入批次待提交'
      }
    ],
    ...overrides
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <OverviewPage />
    </QueryClientProvider>
  );
  return client;
}

function respond(data: unknown) {
  mockedRequest.mockResolvedValue(data as never);
}

describe('概览页', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    navigateMock.mockReset();
  });

  it('[AC-2] 渲染指标卡、近 7 天活跃、待处理、最近活动与权限边界', async () => {
    const data = overviewData();
    respond(data);
    renderPage();

    expect(await screen.findByText('2 个导入批次待提交')).toBeInTheDocument();
    expect(screen.getByText('用户总数')).toBeInTheDocument();
    expect(screen.getByText('128')).toBeInTheDocument();
    expect(screen.getByText('今日活跃')).toBeInTheDocument();
    expect(screen.getByText('17')).toBeInTheDocument();
    expect(screen.getByText('累计答题')).toBeInTheDocument();
    expect(screen.getByText('4,321 句')).toBeInTheDocument();
    expect(screen.getByText('模型成本估算')).toBeInTheDocument();
    expect(screen.getByText('¥28.5 估算')).toBeInTheDocument();

    expect(screen.getByRole('img', { name: '近 7 天活跃柱状，共 21 次作答' })).toBeInTheDocument();
    expect(screen.getByTitle('12-23 · 3 次作答')).toBeInTheDocument();
    expect(screen.getByText('7 天前')).toBeInTheDocument();
    expect(screen.getByText('今天')).toBeInTheDocument();

    expect(screen.getByText('learner')).toBeInTheDocument();
    expect(screen.getByText('完成 12 句练习')).toBeInTheDocument();
    expect(screen.getByTitle(formatDateTime('2026-12-27T05:30:00Z'))).toHaveTextContent(
      relativeTimeLabel('2026-12-27T05:30:00Z')
    );

    expect(screen.getByText('用户')).toBeInTheDocument();
    expect(screen.getByText('练习、复习、统计、设置、自己的记录')).toBeInTheDocument();
    expect(screen.getByText('管理员')).toBeInTheDocument();
    expect(screen.getByText('以上全部 + 用户管理、题库导入、模型配置、审计日志')).toBeInTheDocument();
    expect(screen.getByText('任何人都不行')).toBeInTheDocument();
    expect(screen.getByText('查看密码、模拟登录、修改成绩')).toBeInTheDocument();

    expect(mockedRequest).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/admin/overview' })
    );
  });

  it('[AC-2] 待处理按 id 跳转新路由，忽略后端旧 href', async () => {
    respond(
      overviewData({
        todos: [
          {
            href: '/admin?tab=banks',
            id: 'import',
            meta: '导入说明',
            title: '导入待处理'
          },
          {
            href: '/admin?tab=generation',
            id: 'generation',
            meta: '生成说明',
            title: '生成待处理'
          },
          {
            href: '/admin?tab=audit',
            id: 'logs',
            meta: '日志说明',
            title: '日志待处理'
          }
        ]
      })
    );
    renderPage();

    await screen.findByText('导入待处理');
    const buttons = screen.getAllByRole('button', { name: /处\s*理/u });
    expect(buttons).toHaveLength(3);

    fireEvent.click(buttons[0]!);
    expect(navigateMock).toHaveBeenNthCalledWith(1, { to: '/banks' });
    fireEvent.click(buttons[1]!);
    expect(navigateMock).toHaveBeenNthCalledWith(2, { to: '/generation' });
    fireEvent.click(buttons[2]!);
    expect(navigateMock).toHaveBeenNthCalledWith(3, { to: '/audit-logs' });
    expect(navigateMock).toHaveBeenCalledTimes(3);
  });

  it('[AC-2] 未知待处理 id 禁用处理按钮且不跳转', async () => {
    respond(
      overviewData({
        todos: [
          {
            href: '/admin?tab=legacy',
            id: 'mystery',
            meta: '未知事项',
            title: '未知待处理'
          }
        ]
      })
    );
    renderPage();

    await screen.findByText('未知待处理');
    const button = screen.getByRole('button', { name: /处\s*理/u });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('[AC-2] 待处理、最近活动与活跃数据为空时显示空态', async () => {
    respond(overviewData({ active7d: [], activity: [], todos: [] }));
    renderPage();

    expect(await screen.findByText('暂无活跃数据。')).toBeInTheDocument();
    expect(screen.getByText('暂无待处理事项。')).toBeInTheDocument();
    expect(screen.getByText('还没有练习活动。')).toBeInTheDocument();
  });

  it('[AC-2] 加载中显示汇总提示', () => {
    mockedRequest.mockImplementation(() => new Promise(() => {}));
    renderPage();

    expect(screen.getByText('正在汇总运营数据…')).toBeInTheDocument();
    expect(document.querySelector('.ant-spin')).not.toBeNull();
  });

  it('[AC-2] 请求失败显示 PageError 并可重试', async () => {
    mockedRequest
      .mockRejectedValueOnce(new Error('服务暂时不可用'))
      .mockResolvedValue(overviewData() as never);
    renderPage();

    expect(await screen.findByText('概览加载失败')).toBeInTheDocument();
    expect(screen.getByText('服务暂时不可用')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /重\s*试/u }));
    expect(await screen.findByText('用户总数')).toBeInTheDocument();
    expect(mockedRequest).toHaveBeenCalledTimes(2);
  });
});
