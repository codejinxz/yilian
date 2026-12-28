import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchAuditLogs } from '@/service/api';
import { request } from '@/service/request';
import AuditLogsPage from '@/features/audit-logs/audit-logs-page';
import type { AuditLog, PageResponse } from '@/service/api';

// 只替换 HTTP 客户端这一层边界：参数拼装、schema 校验、查询键与页面状态机都用真实实现
vi.mock('@/service/request', () => ({ request: vi.fn() }));

const mockedRequest = vi.mocked(request);

function pageOf(items: AuditLog[], overrides: Partial<PageResponse<AuditLog>> = {}): PageResponse<AuditLog> {
  return { hasNext: false, items, page: 1, size: 20, total: items.length, totalPages: 1, ...overrides };
}

const sampleRow: AuditLog = {
  action: 'USER_DISABLE',
  actorId: '1',
  actorName: 'admin',
  actorRole: 'ADMIN',
  clientIp: '127.0.0.1',
  createdAt: '2026-12-27T05:30:00Z',
  durationMs: 12,
  id: '100',
  module: 'admin',
  outcome: 'SUCCESS',
  reason: '用户申请',
  targetId: '2',
  targetType: 'USER'
};

const failedRow: AuditLog = {
  action: 'BANK_UPDATE',
  actorId: '1',
  actorName: 'admin',
  actorRole: 'ADMIN',
  clientIp: null,
  createdAt: '2026-12-26T01:00:00Z',
  durationMs: null,
  id: '99',
  module: 'content',
  outcome: 'FAILURE',
  reason: null,
  targetId: null,
  targetType: null
};

/** 系统触发的审计行：角色快照 SYSTEM、actorId 为空；服务端 id 为数字，经 idSchema 归一为字符串。 */
const systemRow = {
  action: 'LOGIN',
  actorId: null,
  actorName: 'unknown',
  actorRole: 'SYSTEM',
  clientIp: '0:0:0:0:0:0:0:1',
  createdAt: '2026-12-27T15:40:21.502279Z',
  durationMs: 150,
  id: 1053,
  module: 'account',
  outcome: 'SUCCESS',
  reason: null,
  targetId: null,
  targetType: null
} as unknown as AuditLog;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuditLogsPage />
    </QueryClientProvider>
  );
  return client;
}

/** 请求层收到的参数（去掉 TanStack Query 传入的 signal）。 */
function lastParams() {
  const calls = mockedRequest.mock.calls;
  const config = calls[calls.length - 1]?.[0] as unknown as { params?: Record<string, unknown>; url: string };
  const { signal: _signal, ...params } = config.params ?? {};
  return { params, url: config.url };
}

describe('操作日志页', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
  });

  it('[AC-3] 按契约字段渲染记录：动作、操作者、IP、对象、原因、结果、耗时、本地时间', async () => {
    mockedRequest.mockResolvedValueOnce(pageOf([sampleRow, failedRow]));
    renderPage();

    expect(await screen.findByText('USER_DISABLE')).toBeInTheDocument();
    expect(screen.getByText('BANK_UPDATE')).toBeInTheDocument();
    expect(screen.getAllByText('admin').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('127.0.0.1')).toBeInTheDocument();
    // 对象类型与对象 id 渲染在相邻的两个元素里
    expect(screen.getByText('USER')).toBeInTheDocument();
    expect(screen.getByText('#2')).toBeInTheDocument();
    expect(screen.getByText('用户申请')).toBeInTheDocument();
    expect(screen.getByText('成功')).toBeInTheDocument();
    expect(screen.getByText('失败')).toBeInTheDocument();
    expect(screen.getByText('12 ms')).toBeInTheDocument();
    expect(screen.getByText('共 2 条')).toBeInTheDocument();
    // 失败行的可空字段（IP/对象/原因/耗时）渲染为占位符
    expect(screen.getAllByText('—')).toHaveLength(4);
    // 时间按浏览器本地时区展示（UTC 05:30 换算到本地）
    expect(screen.getByText(/2026-12-27 \d{2}:30:00/)).toBeInTheDocument();
    expect(lastParams().url).toBe('/admin/audit-logs');
  });

  it('[AC-3] 首屏不带筛选：只有 page 与 size', async () => {
    mockedRequest.mockResolvedValue(pageOf([]));
    renderPage();

    await screen.findByText('没有匹配的记录');

    expect(lastParams()).toEqual({ params: { page: 1, size: 20 }, url: '/admin/audit-logs' });
  });

  it('[AC-3] 筛选按契约参数发出：关键字去空格、模块精确值、起止日期；查询回到第 1 页', async () => {
    mockedRequest.mockResolvedValue(pageOf([sampleRow]));
    renderPage();
    await screen.findByText('USER_DISABLE');

    fireEvent.change(screen.getByLabelText('关键字'), { target: { value: '  login ' } });
    fireEvent.change(screen.getByLabelText('开始日期'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('结束日期'), { target: { value: '2026-12-27' } });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '模块' }));
    fireEvent.click(await screen.findByText('admin', { selector: '.ant-select-item-option-content' }));
    fireEvent.click(screen.getByRole('button', { name: /^查\s*询$/ }));

    await waitFor(() => {
      expect(lastParams()).toEqual({
        params: { from: '2026-12-01', keyword: 'login', module: 'admin', page: 1, size: 20, to: '2026-12-27' },
        url: '/admin/audit-logs'
      });
    });
  });

  it('[AC-3] 翻页把新页码发给后端；改筛选后回到第 1 页', async () => {
    // 后端按请求页码回显 current 页；表格分页器据此停在用户点的那一页
    mockedRequest.mockImplementation(async config => {
      const page = (config.params as { page: number }).page;
      return pageOf([sampleRow], { hasNext: page < 4, page, total: 80, totalPages: 4 });
    });
    renderPage();
    await screen.findByText('USER_DISABLE');
    expect(lastParams().params).toEqual({ page: 1, size: 20 });

    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(lastParams().params).toEqual({ page: 2, size: 20 });
    });

    fireEvent.click(await screen.findByTitle('3'));
    await waitFor(() => {
      expect(lastParams().params).toEqual({ page: 3, size: 20 });
    });

    fireEvent.change(screen.getByLabelText('关键字'), { target: { value: 'k' } });
    fireEvent.click(screen.getByRole('button', { name: /^查\s*询$/ }));
    await waitFor(() => {
      expect(lastParams().params).toEqual({ keyword: 'k', page: 1, size: 20 });
    });
  });

  it('[AC-3] 重置筛选：输入框清空，并回到未筛选的第 1 页', async () => {
    mockedRequest.mockResolvedValue(pageOf([sampleRow]));
    renderPage();
    await screen.findByText('USER_DISABLE');

    fireEvent.change(screen.getByLabelText('关键字'), { target: { value: 'nothing' } });
    fireEvent.change(screen.getByLabelText('开始日期'), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: /^查\s*询$/ }));
    await waitFor(() => {
      expect(lastParams().params).toEqual({ from: '2026-12-01', keyword: 'nothing', page: 1, size: 20 });
    });
    const requestsBeforeReset = mockedRequest.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: /^重\s*置$/ }));

    await waitFor(() => {
      expect(screen.getByLabelText('关键字')).toHaveValue('');
      expect(screen.getByLabelText('开始日期')).toHaveValue('');
    });
    // 未筛选的第 1 页在首屏已经取回且仍在 staleTime 内：直接复用缓存，不再发请求
    expect(mockedRequest.mock.calls.length).toBe(requestsBeforeReset);
    expect(screen.getByText('USER_DISABLE')).toBeInTheDocument();
  });

  it('[AC-3] 改页大小：回到第 1 页并按新 size 请求', async () => {
    mockedRequest.mockImplementation(async config => {
      const { page, size } = config.params as { page: number; size: number };
      return pageOf([sampleRow], { hasNext: page < 3, page, size, total: 60, totalPages: 3 });
    });
    renderPage();
    await screen.findByText('USER_DISABLE');

    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(lastParams().params).toEqual({ page: 2, size: 20 });
    });

    fireEvent.mouseDown(
      await waitFor(() => {
        const combo = document.querySelector('.ant-pagination-options input[role="combobox"]');
        if (!combo) throw new Error('页大小选择器尚未渲染');
        return combo;
      })
    );
    fireEvent.click(await screen.findByText(/^10\s*(?:\/\s*page|条\/页)$/u, { selector: '.ant-select-item-option-content' }));

    await waitFor(() => {
      expect(lastParams().params).toEqual({ page: 1, size: 10 });
    });
  });

  it('[AC-3] 系统触发的审计行（角色快照 SYSTEM、无操作者 id、数字 id）能通过契约校验并渲染', async () => {
    mockedRequest.mockResolvedValue(pageOf([systemRow]));
    renderPage();

    expect(await screen.findByText('LOGIN')).toBeInTheDocument();
    // 操作者与角色快照渲染在相邻元素里
    expect(screen.getByText('unknown')).toBeInTheDocument();
    expect(screen.getByText('（SYSTEM）')).toBeInTheDocument();
    expect(screen.getByText('150 ms')).toBeInTheDocument();
  });

  it('[AC-3] 空结果：显示空态', async () => {
    mockedRequest.mockResolvedValue(pageOf([]));
    renderPage();

    expect(await screen.findByText('没有匹配的记录')).toBeInTheDocument();
  });

  it('[AC-3] 失败态：展示后端文案并可重试', async () => {
    mockedRequest.mockRejectedValueOnce(new Error('服务暂时不可用'));
    renderPage();

    expect(await screen.findByText('操作日志加载失败')).toBeInTheDocument();
    expect(screen.getByText('服务暂时不可用')).toBeInTheDocument();

    mockedRequest.mockResolvedValue(pageOf([sampleRow]));
    fireEvent.click(screen.getByRole('button', { name: /^重\s*试$/ }));

    expect(await screen.findByText('USER_DISABLE')).toBeInTheDocument();
    expect(mockedRequest).toHaveBeenCalledTimes(2);
  });

  it('[AC-3] 加载态：请求未返回前表格处于 loading', async () => {
    mockedRequest.mockImplementation(() => new Promise(() => {}));
    renderPage();

    expect(await document.querySelector('.ant-spin')).not.toBeNull();
  });

  it('[AC-3] fetchAuditLogs 把参数原样交给请求层，并按契约校验响应', async () => {
    mockedRequest.mockResolvedValueOnce(pageOf([{ ...sampleRow, id: 1053 } as unknown as AuditLog]) as unknown as Awaited<ReturnType<typeof request>>);

    const page = await fetchAuditLogs({ from: '2026-12-01', keyword: 'login', module: 'admin', page: 1, size: 20, to: '2026-12-27' });

    // 数字 id 经契约校验归一为字符串
    expect(page.items[0]?.id).toBe('1053');
    expect(mockedRequest.mock.calls[0]?.[0]).toMatchObject({
      params: { from: '2026-12-01', keyword: 'login', module: 'admin', page: 1, size: 20, to: '2026-12-27' },
      url: '/admin/audit-logs'
    });
  });

  it('[AC-3] fetchAuditLogs 拒绝不符合契约的响应', async () => {
    mockedRequest.mockResolvedValueOnce({ items: [{ id: '1' }], page: 1 } as unknown as Awaited<ReturnType<typeof request>>);

    await expect(fetchAuditLogs({ page: 1, size: 20 })).rejects.toThrow();
  });
});
