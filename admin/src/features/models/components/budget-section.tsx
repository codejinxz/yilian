import { Button, Card, Input, Space, Tag, Typography } from 'antd';
import { useRef } from 'react';

import { LoadingBlock } from './loading-block';
import type { BudgetFormState } from './model-constants';

export interface BudgetSectionProps {
  /** 预算与定价表单状态；config 到位前为 null。 */
  form: BudgetFormState | null;
  /** 表单字段变化。 */
  onChange: (next: BudgetFormState) => void;
  /** 提交保存。 */
  onSubmit: () => void;
  /** 保存进行中。 */
  pending: boolean;
}

/**
 * 预算与定价编辑区块：月度预算可清除，定价行支持增删并保持受控行键稳定。
 * @param props 表单状态、变更与提交回调
 */
export function BudgetSection({ form, onChange, onSubmit, pending }: BudgetSectionProps) {
  const pricingRowSeqRef = useRef(0);

  return (
    <Card
      extra={<Tag>护栏即时生效</Tag>}
      title="预算"
    >
      <Typography.Paragraph className="mt-0! mb-12px! text-13px text-secondary">
        月度成本上限（UTC 自然月口径）：到 80% 在日志与上方用量状态提醒管理员，到 100% 自动降级——答疑拒新调用（40306）、复核走降级文案、申诉初裁落「预算不可用」占位；未设预算=护栏不生效。定价只对精确匹配的模型生效，未定价模型的调用不计入预算。
      </Typography.Paragraph>

      {form ? (
        <form
          aria-label="预算与定价"
          onSubmit={event => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className="flex flex-wrap items-end gap-x-32px gap-y-16px">
            <div className="flex min-w-220px flex-col gap-6px">
              <div className="font-mono text-11px text-tertiary">月度预算（元）</div>
              <Input
                aria-label="月度预算（元）"
                className="font-mono"
                inputMode="decimal"
                onChange={event => onChange({ ...form, budget: event.target.value })}
                placeholder="未设预算（留空=不设）"
                value={form.budget}
              />
            </div>
          </div>

          <div className="mt-20px flex flex-col gap-8px">
            <div className="font-mono text-11px text-tertiary">模型定价（每百万 token 单价，元）</div>
            {form.rows.length === 0 ? (
              <div className="text-12px text-tertiary">未设定价：所有调用不计入预算。</div>
            ) : (
              <div className="flex flex-col gap-8px">
                {form.rows.map((row, index) => (
                  <div
                    className="flex flex-wrap items-center gap-8px"
                    key={row.id}
                  >
                    <Input
                      aria-label={`定价行 ${index + 1} 模型名`}
                      className="min-w-180px flex-1 font-mono"
                      onChange={event => {
                        const rows = [...form.rows];
                        rows[index] = { ...row, model: event.target.value };
                        onChange({ ...form, rows });
                      }}
                      placeholder="模型名（与调用快照精确匹配）"
                      value={row.model}
                    />
                    <Input
                      aria-label={`定价行 ${index + 1} 输入单价`}
                      className="font-mono"
                      inputMode="decimal"
                      onChange={event => {
                        const rows = [...form.rows];
                        rows[index] = { ...row, input: event.target.value };
                        onChange({ ...form, rows });
                      }}
                      placeholder="输入单价"
                      style={{ width: 140 }}
                      value={row.input}
                    />
                    <Input
                      aria-label={`定价行 ${index + 1} 输出单价`}
                      className="font-mono"
                      inputMode="decimal"
                      onChange={event => {
                        const rows = [...form.rows];
                        rows[index] = { ...row, output: event.target.value };
                        onChange({ ...form, rows });
                      }}
                      placeholder="输出单价"
                      style={{ width: 140 }}
                      value={row.output}
                    />
                    <Button
                      aria-label={`删除定价行 ${index + 1}`}
                      onClick={() =>
                        onChange({
                          ...form,
                          rows: form.rows.filter((_, rowIndex) => rowIndex !== index)
                        })
                      }
                      size="small"
                    >
                      删除
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div>
              <Button
                onClick={() => {
                  pricingRowSeqRef.current += 1;
                  onChange({
                    ...form,
                    rows: [
                      ...form.rows,
                      {
                        id: `new-${pricingRowSeqRef.current}`,
                        input: '',
                        model: '',
                        output: ''
                      }
                    ]
                  });
                }}
              >
                增加定价行
              </Button>
            </div>
          </div>

          <Space
            className="mt-24px"
            wrap
          >
            <Button
              htmlType="submit"
              loading={pending}
              type="primary"
            >
              保存预算与定价
            </Button>
            <span className="font-mono text-11px text-tertiary">
              保存即时生效；定价与成本为估算口径，非厂商账单。
            </span>
          </Space>
        </form>
      ) : (
        <LoadingBlock label="预算加载中…" />
      )}
    </Card>
  );
}
