import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Button, Card, Col, Empty, Row, Spin, Statistic, Typography } from 'antd';
import type { ReactNode } from 'react';

import { PageError } from '@/features/admin-shared/components/page-error';
import { formatDateTime, relativeTimeLabel } from '@/features/admin-shared/format';
import { getAdminOverview } from '@/service/api';
import { SERIF_FONT_STACK, paperPalette } from '@/theme';

/** 概览页的权限边界三行；展示性约定，不是权限实现。 */
const PERMISSION_ROWS: Array<{ role: string; scope: string }> = [
  { role: '用户', scope: '练习、复习、统计、设置、自己的记录' },
  { role: '管理员', scope: '以上全部 + 用户管理、题库导入、模型配置、审计日志' },
  { role: '任何人都不行', scope: '查看密码、模拟登录、修改成绩' }
];

/** 待处理事项 id 到新管理端路由的映射；忽略后端旧 href。 */
const TODO_TARGETS = {
  generation: '/generation',
  import: '/banks',
  logs: '/audit-logs'
} as const;

type TodoTarget = (typeof TODO_TARGETS)[keyof typeof TODO_TARGETS];

const VALUE_STYLE = {
  color: paperPalette.vermilion,
  fontFamily: SERIF_FONT_STACK
};

/**
 * 查待处理事项对应的新路由；未知 id 返回 undefined，不提供无效跳转。
 * @param id 待处理事项 id
 * @returns 新管理端路由或 undefined
 */
function todoTarget(id: string): TodoTarget | undefined {
  return (TODO_TARGETS as Record<string, TodoTarget | undefined>)[id];
}

/**
 * 取柱状图柱子底色：末柱朱红，其余有值浅朱红，无值灰底。
 * @param isLast 是否最后一根柱子
 * @param count 当日作答数
 * @returns CSS 背景色
 */
function barColor(isLast: boolean, count: number): string {
  if (isLast) {
    return paperPalette.vermilion;
  }
  if (count > 0) {
    return 'rgba(178, 58, 46, 0.35)';
  }
  return 'rgba(28, 27, 24, 0.08)';
}

/**
 * 管理端概览：四项指标、近 7 天活跃、待处理、最近活动与权限边界。
 * 数据来自 /admin/overview；待处理按 id 跳转到独立管理端页面。
 */
export default function OverviewPage() {
  const navigate = useNavigate();
  const overview = useQuery({
    queryFn: ({ signal }) => getAdminOverview(signal),
    queryKey: ['admin', 'overview'],
    retry: false
  });

  let content: ReactNode;
  if (overview.isPending) {
    content = (
      <div className="flex flex-col items-center gap-8px py-48px">
        <Spin size="large" />
        <Typography.Text className="text-secondary">正在汇总运营数据…</Typography.Text>
      </div>
    );
  } else if (overview.isError) {
    content = (
      <PageError
        error={overview.error}
        onRetry={() => overview.refetch().catch(() => undefined)}
        title="概览加载失败"
      />
    );
  } else {
    content = (
      <OverviewContent
        data={overview.data}
        onNavigate={target => navigate({ to: target })}
      />
    );
  }

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title className="mt-0!" level={4}>
        概览
      </Typography.Title>
      {content}
    </div>
  );
}

/** 概览数据区：指标卡、7 天活跃、待处理、最近活动与权限边界。 */
function OverviewContent({
  data,
  onNavigate
}: {
  data: Awaited<ReturnType<typeof getAdminOverview>>;
  onNavigate: (target: TodoTarget) => void;
}) {
  const { metrics } = data;
  const totalActive7d = data.active7d.reduce((sum, day) => sum + day.count, 0);
  const maxActive = Math.max(1, ...data.active7d.map(day => day.count));

  const metricItems = [
    { label: '用户总数', value: metrics.totalUsers },
    { label: '今日活跃', value: metrics.activeToday },
    { label: '累计答题', value: `${metrics.totalAttempts.toLocaleString()} 句` },
    { label: '模型成本估算', value: `¥${metrics.estimatedCost.toFixed(1)} 估算` }
  ];

  return (
    <>
      <Row gutter={[16, 16]}>
        {metricItems.map(item => (
          <Col
            key={item.label}
            lg={6}
            sm={12}
            xs={24}
          >
            <Card size="small">
              <Statistic
                styles={{ content: VALUE_STYLE }}
                title={item.label}
                value={item.value}
              />
            </Card>
          </Col>
        ))}
      </Row>

      <Card title="近 7 天活跃">
        {data.active7d.length === 0 ? (
          <Empty description="暂无活跃数据。" />
        ) : (
          <>
            <div
              aria-label={`近 7 天活跃柱状，共 ${totalActive7d} 次作答`}
              className="flex h-92px items-end gap-5px"
              role="img"
            >
              {data.active7d.map((day, index) => (
                <div
                  key={day.date}
                  style={{
                    backgroundColor: barColor(index === data.active7d.length - 1, day.count),
                    flex: 1,
                    height: `${Math.max(8, Math.round((day.count / maxActive) * 100))}%`,
                    minHeight: 2
                  }}
                  title={`${day.date.slice(5)} · ${day.count} 次作答`}
                />
              ))}
            </div>
            <div className="mt-8px flex justify-between font-mono text-11px text-tertiary">
              <span>7 天前</span>
              <span>今天</span>
            </div>
          </>
        )}
      </Card>

      <Card title="待处理">
        {data.todos.length === 0 ? (
          <Empty description="暂无待处理事项。" />
        ) : (
          <div className="flex flex-col">
            {data.todos.map(todo => {
              const target = todoTarget(todo.id);
              return (
                <div
                  className="flex items-center justify-between gap-16px border-b border-border py-12px last:border-b-0"
                  key={todo.id}
                >
                  <div className="min-w-0">
                    <Typography.Text strong>{todo.title}</Typography.Text>
                    <div className="font-mono text-12px text-tertiary">{todo.meta}</div>
                  </div>
                  <Button
                    disabled={!target}
                    onClick={() => {
                      if (target) {
                        onNavigate(target);
                      }
                    }}
                    type="link"
                  >
                    处理
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="最近活动">
        {data.activity.length === 0 ? (
          <Empty description="还没有练习活动。" />
        ) : (
          <div className="flex flex-col">
            {data.activity.map(item => (
              <div
                className="flex items-center justify-between gap-16px border-b border-border py-12px last:border-b-0"
                key={item.id}
              >
                <div className="min-w-0">
                  <Typography.Text strong>{item.who}</Typography.Text>
                  <div className="font-mono text-12px text-tertiary">{item.what}</div>
                </div>
                <span
                  className="whitespace-nowrap font-mono text-11px text-tertiary"
                  title={formatDateTime(item.at)}
                >
                  {relativeTimeLabel(item.at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="权限边界">
        <div className="flex flex-col">
          {PERMISSION_ROWS.map(row => (
            <div
              className="flex flex-col gap-4px border-b border-border py-12px last:border-b-0"
              key={row.role}
            >
              <Typography.Text strong>{row.role}</Typography.Text>
              <Typography.Text className="text-secondary">{row.scope}</Typography.Text>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
