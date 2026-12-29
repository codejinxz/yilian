import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formatDateTime, relativeTimeLabel, timeRangeParams } from '@/features/admin-shared/format';
import ErrorsPage from '@/features/errors/errors-page';
import { request } from '@/service/request';

vi.mock('@/service/request', () => ({ request: vi.fn() }));

const mockedRequest = vi.mocked(request);

const ERROR_LOG_ROW = {
  clientIp: '127.0.0.1',
  createdAt: '2026-01-05T08:00:00Z',
  exceptionClass: 'IllegalStateException',
  id: 9001,
  message: '示例异常消息',
  module: 'admin',
  operator: 'admin',
  requestMethod: 'POST',
  requestPath: '/api/admin/example',
  traceId: 'trace-9001',
  userId: null
};

const ERROR_LOG_DETAIL = {
  ...ERROR_LOG_ROW,
  stackTrace: 'java.lang.IllegalStateException: boom\n\tat demo.Main(Main.java:1)'
};

interface RequestConfig {
  data?: unknown;
  method?: string;
  params?: Record<string, unknown>;
  signal?: AbortSignal;
  url: string;
}

function pageOf<T>(
  items: T[],
  overrides: Partial<{
    hasNext: boolean;
    page: number;
    size: number;
    total: number;
    totalPages: number;
  }> = {}
) {
  const page = overrides.page ?? 1;
  const size = overrides.size ?? 10;
  const total = overrides.total ?? items.length;
  const totalPages = overrides.totalPages ?? Math.max(1, Math.ceil(total / size));
  return {
    hasNext: overrides.hasNext ?? page < totalPages,
    items,
    page,
    size,
    total,
    totalPages
  };
}

function installMock(handler: (config: RequestConfig) => unknown | Promise<unknown>) {
  mockedRequest.mockImplementation(async config => {
    const result = await handler(config as unknown as RequestConfig);
    return result as never;
  });
}

function configs(): RequestConfig[] {
  return mockedRequest.mock.calls.map(([config]) => config as unknown as RequestConfig);
}

function listConfigs(): RequestConfig[] {
  return configs().filter(config => config.url === '/admin/error-logs');
}

function paramsOf(config: RequestConfig | undefined): Record<string, unknown> {
  const { signal: _signal, ...params } = config?.params ?? {};
  return params;
}

function lastListParams(): Record<string, unknown> {
  return paramsOf(listConfigs()[listConfigs().length - 1]);
}

async function chooseSelectOption(ariaLabel: string, optionText: string) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: ariaLabel }));
  const matches = await screen.findAllByText(optionText, {
    selector: '.ant-select-item-option-content'
  });
  const option =
    matches.find(node => !node.closest('.ant-select-dropdown-hidden')) ?? matches[matches.length - 1];
  if (!option) {
    throw new Error(`未找到选项：${optionText}`);
  }
  fireEvent.click(option);
}

/**
 * 构造带 response.data.message 的错误对象，模拟请求层抛出的接口错误形状。
 * @param message 后端错误文案
 * @returns Error 实例
 */
function backendError(message: string): Error {
  return Object.assign(new Error(message), {
    response: { data: { message } }
  });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ErrorsPage />
    </QueryClientProvider>
  );
  return client;
}

describe('异常日志页', () => {
  beforeEach(() => {
    mockedRequest.mockReset();
  });

  it('[AC-9] 首屏默认近 30 天窗口与分页参数并渲染列表字段', async () => {
    const range = timeRangeParams('all', 30);
    installMock(config => {
      if (config.url === '/admin/error-logs') {
        return pageOf([ERROR_LOG_ROW]);
      }
      throw new Error(`unexpected ${config.url}`);
    });
    renderPage();

    expect(await screen.findByText('IllegalStateException')).toBeInTheDocument();
    expect(screen.getByText('示例异常消息')).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByText('127.0.0.1')).toBeInTheDocument();
    expect(screen.getByText(/trace-9001 · admin/)).toBeInTheDocument();
    expect(screen.getByTitle(formatDateTime(ERROR_LOG_ROW.createdAt))).toHaveTextContent(
      relativeTimeLabel(ERROR_LOG_ROW.createdAt)
    );
    expect(screen.getByText('异常日志默认保留 30 天；堆栈只进后台。')).toBeInTheDocument();

    expect(listConfigs()).toHaveLength(1);
    expect(lastListParams()).toEqual({ ...range, page: 1, size: 10 });
  });

  it('[AC-9] 关键字、模块与时间范围经查询按钮/回车应用并回到第 1 页', async () => {
    installMock(config => {
      if (config.url !== '/admin/error-logs') {
        throw new Error(`unexpected ${config.url}`);
      }
      const params = paramsOf(config);
      const pageNum = Number(params.page ?? 1);
      const size = Number(params.size ?? 10);
      return pageOf([ERROR_LOG_ROW], {
        hasNext: pageNum < 3,
        page: pageNum,
        size,
        total: 25,
        totalPages: 3
      });
    });
    renderPage();

    await screen.findByText('IllegalStateException');
    expect(lastListParams()).toEqual({ ...timeRangeParams('all', 30), page: 1, size: 10 });

    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(lastListParams()).toMatchObject({ page: 2, size: 10 });
    });

    fireEvent.change(screen.getByLabelText('关键字'), { target: { value: '  超时  ' } });
    await chooseSelectOption('模块筛选', 'ai');
    await chooseSelectOption('时间范围', '近 7 天');
    const range7d = timeRangeParams('7d', 30);
    fireEvent.click(screen.getByRole('button', { name: /^查\s*询$/u }));

    await waitFor(() => {
      expect(lastListParams()).toEqual({
        ...range7d,
        keyword: '超时',
        module: 'ai',
        page: 1,
        size: 10
      });
    });

    fireEvent.change(screen.getByLabelText('关键字'), { target: { value: 'trace' } });
    fireEvent.keyDown(screen.getByLabelText('关键字'), {
      code: 'Enter',
      key: 'Enter',
      keyCode: 13
    });
    await waitFor(() => {
      expect(lastListParams()).toEqual({
        ...range7d,
        keyword: 'trace',
        module: 'ai',
        page: 1,
        size: 10
      });
    });
  });

  it('[AC-9] 翻页与切换每页条数请求对应参数', async () => {
    installMock(config => {
      if (config.url !== '/admin/error-logs') {
        throw new Error(`unexpected ${config.url}`);
      }
      const params = paramsOf(config);
      const pageNum = Number(params.page ?? 1);
      const size = Number(params.size ?? 10);
      const total = 60;
      return pageOf([ERROR_LOG_ROW], {
        hasNext: pageNum * size < total,
        page: pageNum,
        size,
        total,
        totalPages: Math.ceil(total / size)
      });
    });
    renderPage();
    await screen.findByText('IllegalStateException');

    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(lastListParams()).toMatchObject({ page: 2, size: 10 });
    });

    fireEvent.mouseDown(
      await waitFor(() => {
        const combo = document.querySelector('.ant-pagination-options input[role="combobox"]');
        if (!combo) {
          throw new Error('页大小选择器尚未渲染');
        }
        return combo;
      })
    );
    fireEvent.click(
      await screen.findByText(/^20\s*(?:\/\s*page|条\/页)$/u, {
        selector: '.ant-select-item-option-content'
      })
    );

    await waitFor(() => {
      expect(lastListParams()).toMatchObject({ page: 1, size: 20 });
    });
  });

  it('[AC-9] 查看详情仅打开时请求，抽屉展示 traceId/异常类/meta/消息/堆栈，关闭清空后再打开可重新请求', async () => {
    const detailRequests: string[] = [];
    installMock(config => {
      if (config.url === '/admin/error-logs') {
        return pageOf([ERROR_LOG_ROW]);
      }
      if (config.url === '/admin/error-logs/9001') {
        detailRequests.push(config.url);
        return ERROR_LOG_DETAIL;
      }
      throw new Error(`unexpected ${config.url}`);
    });
    renderPage();

    await screen.findByText('IllegalStateException');
    expect(detailRequests).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /查\s*看/u }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/traceId：trace-9001/)).toBeInTheDocument();
    expect(within(dialog).getByText(/异常类：IllegalStateException/)).toBeInTheDocument();
    expect(
      within(dialog).getByText(/admin · admin · 127\.0\.0\.1 · /)
    ).toBeInTheDocument();
    expect(within(dialog).getByText('示例异常消息')).toBeInTheDocument();
    const pre = dialog.querySelector('pre');
    expect(pre).not.toBeNull();
    expect(pre?.textContent).toContain('java.lang.IllegalStateException: boom');
    expect(detailRequests).toHaveLength(1);

    fireEvent.click(document.querySelector('.ant-drawer-close') as Element);
    await waitFor(() => {
      expect(screen.queryByText(/traceId：trace-9001/)).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /查\s*看/u }));
    await waitFor(() => {
      expect(detailRequests).toHaveLength(2);
    });
  });

  it('[AC-9] 详情加载失败在抽屉内显示 PageError，可重试且列表保持可见', async () => {
    let detailAttempts = 0;
    installMock(config => {
      if (config.url === '/admin/error-logs') {
        return pageOf([ERROR_LOG_ROW]);
      }
      if (config.url === '/admin/error-logs/9001') {
        detailAttempts += 1;
        if (detailAttempts === 1) {
          throw backendError('详情服务异常');
        }
        return ERROR_LOG_DETAIL;
      }
      throw new Error(`unexpected ${config.url}`);
    });
    renderPage();

    await screen.findByText('IllegalStateException');
    fireEvent.click(screen.getByRole('button', { name: /查\s*看/u }));
    expect(await screen.findByText('异常详情加载失败')).toBeInTheDocument();
    expect(screen.getByText('详情服务异常')).toBeInTheDocument();
    expect(screen.getByText('IllegalStateException')).toBeInTheDocument();
    expect(listConfigs()).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /重\s*试/u }));
    expect(await screen.findByText(/traceId：trace-9001/)).toBeInTheDocument();
    expect(detailAttempts).toBe(2);
  });

  it('[AC-9] 列表失败显示 PageError 并可重试', async () => {
    let attempts = 0;
    installMock(config => {
      if (config.url !== '/admin/error-logs') {
        throw new Error(`unexpected ${config.url}`);
      }
      attempts += 1;
      if (attempts === 1) {
        throw new Error('服务暂时不可用');
      }
      return pageOf([ERROR_LOG_ROW]);
    });
    renderPage();

    expect(await screen.findByText('异常日志加载失败')).toBeInTheDocument();
    expect(screen.getByText('服务暂时不可用')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /重\s*试/u }));
    expect(await screen.findByText('IllegalStateException')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it('[AC-9] 空列表显示空态', async () => {
    installMock(config => {
      if (config.url !== '/admin/error-logs') {
        throw new Error(`unexpected ${config.url}`);
      }
      return pageOf([]);
    });
    renderPage();

    expect(await screen.findByText('没有匹配的异常。')).toBeInTheDocument();
    expect(screen.getByText('异常日志默认保留 30 天；堆栈只进后台。')).toBeInTheDocument();
  });

  it('[AC-9] 加载中显示表格 loading', () => {
    mockedRequest.mockImplementation(() => new Promise(() => {}));
    renderPage();

    expect(document.querySelector('.ant-spin')).not.toBeNull();
  });
});
