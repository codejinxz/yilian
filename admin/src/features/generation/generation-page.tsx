import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Input, Select, Space, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { showErrorMessage, showInfoMessage, showSuccessMessage } from '@/config';
import {
  GEN_TAGS,
  IMPORT_STATUS_LABELS,
  LEVELS,
  MOCK_GEN_MODEL_LABEL,
  getErrorMessage,
  levelLabel,
  relativeDayLabel,
  statusTagColor
} from '@/features/admin-shared';
import { PageError, ReasonDialog } from '@/features/admin-shared/components';
import { getAdminBanks } from '@/service/api/banks';
import { importGeneratedSentences } from '@/service/api/generation';
import { getImportBatches, rollbackImport } from '@/service/api/uploads';
import type { ImportBatchView } from '@/service/api/uploads';

import { type GenRowResult, type GenValidation, buildGenPrompt, validatePastedGeneration } from './gen';

/** 数量下拉的固定选项。 */
const COUNT_OPTIONS = ['10', '20', '30'].map(value => ({ label: `${value} 句`, value }));

/** 回滚批次的预设原因；自定义「其他」由原因弹窗固定追加。 */
const ROLLBACK_REASONS = ['内容有误', '误导入'];

/** 考点 chips 的默认选中项。 */
const DEFAULT_TAGS = ['搭配'];

/** 「用当前模型生成」填入的固定示例，结构与 Prompt 约定的 JSON 一致。 */
const GEN_SAMPLE = [
  {
    zh: '随着人们生活水平的提高，越来越多的人开始关注健康。',
    ref: 'As living standards improve, more and more people are paying attention to their health.',
    chunks: [
      { zh: '随着人们生活水平的提高', answers: ['As living standards improve'] },
      { zh: '越来越多的人', answers: ['more and more people'] },
      { zh: '开始关注', answers: ['are paying attention to'] },
      { zh: '健康', answers: ['their health'] }
    ],
    blank: [1, 2],
    tags: ['搭配', '时态'],
    level: 'CET4',
    note: 'As 引导时间状语从句；more and more 作定语；pay attention to 后接名词。'
  },
  {
    zh: '出国旅行前，最好提前了解当地的风俗习惯。',
    ref: 'Before traveling abroad, you had better learn about the local customs in advance.',
    chunks: [
      { zh: '出国旅行前', answers: ['Before traveling abroad'] },
      { zh: '最好', answers: ['you had better'] },
      { zh: '了解', answers: ['learn about'] },
      { zh: '当地的风俗习惯', answers: ['the local customs'] },
      { zh: '提前', answers: ['in advance'] }
    ],
    blank: [1, 3],
    tags: ['搭配'],
    level: 'CET4',
    note: 'had better 后接动词原形；in advance 是固定副词短语，放句末。'
  },
  {
    zh: '高中阶段养成的时间管理习惯，会让人受益终生。',
    ref: 'The time management habits formed in high school will benefit you for a lifetime.',
    chunks: [
      {
        zh: '高中阶段养成的时间管理习惯',
        answers: ['The time management habits formed in high school']
      },
      { zh: '会让人', answers: ['will benefit you'] },
      { zh: '受益终生', answers: ['for a lifetime'] }
    ],
    blank: [1, 2],
    tags: ['从句', '搭配'],
    level: 'CET4',
    note: 'formed in high school 是过去分词短语作后置定语；benefit sb for a lifetime。'
  }
];

/** 校验结果表列：行 / 中文 / 解析 / 校验结果。 */
const VALIDATION_COLUMNS: ColumnsType<GenRowResult> = [
  {
    dataIndex: 'row',
    key: 'row',
    render: (value: number) => <span className="font-mono">{value}</span>,
    title: '行',
    width: 64
  },
  { dataIndex: 'zh', key: 'zh', title: '中文' },
  {
    dataIndex: 'note',
    key: 'note',
    render: (value: string) =>
      value ? (
        <span>{value}</span>
      ) : (
        <Typography.Text type="danger">缺解析</Typography.Text>
      ),
    title: '解析'
  },
  {
    key: 'result',
    render: (_, record) =>
      record.ok ? (
        <Tag color="success">通过</Tag>
      ) : (
        <Typography.Text type="danger">{record.why}</Typography.Text>
      ),
    title: '校验结果'
  }
];

/** 表单字段的标签 + 控件纵向排布。 */
function Field(props: { children: ReactNode; label: string }) {
  const { children, label } = props;
  return (
    <div className="flex flex-col gap-6px">
      <span className="text-13px font-600">{label}</span>
      {children}
    </div>
  );
}

/**
 * 出题页：左侧填需求拼 Prompt、右侧预览与复制，下方粘贴 JSON 校验、导入与最近批次回滚。
 * 「用当前模型生成」只填入固定示例并标注不调用模型，导入与回滚走真实管理端接口。
 */
export default function GenerationPage() {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState('');
  const [levelId, setLevelId] = useState('CET4');
  const [count, setCount] = useState('20');
  const [tags, setTags] = useState<string[]>(DEFAULT_TAGS);
  const [extra, setExtra] = useState('');
  const [prompt, setPrompt] = useState('');
  const [paste, setPaste] = useState('');
  const [validation, setValidation] = useState<GenValidation | null>(null);
  const [targetBankId, setTargetBankId] = useState('');
  const [rollbackTarget, setRollbackTarget] = useState<ImportBatchView | null>(null);
  const demoTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (demoTimerRef.current !== null) {
        window.clearTimeout(demoTimerRef.current);
        demoTimerRef.current = null;
      }
    },
    []
  );

  const banksQuery = useQuery({
    queryKey: ['admin', 'banks', { page: 1, scope: 'gen', size: 100 }],
    queryFn: ({ signal }) => getAdminBanks({ page: 1, size: 100 }, signal),
    retry: false
  });

  const batchesQuery = useQuery({
    queryKey: ['admin', 'uploads', 'list', { page: 1, size: 5 }],
    queryFn: ({ signal }) => getImportBatches({ page: 1, size: 5 }, signal),
    retry: false
  });

  const banks = banksQuery.data?.items ?? [];
  const availableBanks = banks.filter(bank => bank.status !== 'DISABLED' && bank.status !== 'RECYCLED');
  const effectiveBankId = availableBanks.some(bank => bank.id === targetBankId)
    ? targetBankId
    : (availableBanks[0]?.id ?? '');

  function bankName(id: string) {
    return banks.find(bank => bank.id === id)?.name ?? id;
  }

  function invalidateRelatedQueries() {
    const tokens = ['bank', 'sentence', 'overview', 'audit', 'upload'];
    queryClient
      .invalidateQueries({
        predicate: query =>
          query.queryKey.some(
            part => typeof part === 'string' && tokens.some(token => part.toLowerCase().includes(token))
          )
      })
      .catch(() => undefined);
  }

  const importMutation = useMutation({
    mutationFn: (input: { bankId: string; items: Array<Record<string, unknown>> }) =>
      importGeneratedSentences({ ...input, reason: 'AI 生成导入' }),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '导入失败'));
    },
    onSuccess: batch => {
      invalidateRelatedQueries();
      setPaste('');
      setValidation(null);
      showSuccessMessage(`已导入 ${batch.importedRows} 句到「${bankName(batch.bankId)}」，切过去就能练`);
    }
  });

  const rollbackMutation = useMutation({
    mutationFn: (input: { batchId: string; reason: string }) =>
      rollbackImport(input.batchId, { reason: input.reason }),
    onError: error => {
      showErrorMessage(getErrorMessage(error, '回滚失败'));
    },
    onSuccess: () => {
      invalidateRelatedQueries();
      setRollbackTarget(null);
      showSuccessMessage('已回滚，导入的句子进入回收站');
    }
  });

  function generatePrompt() {
    const text = buildGenPrompt({
      count,
      extra,
      levelId,
      levelLabel: levelLabel(levelId),
      tags,
      target
    });
    setPrompt(text);
    showSuccessMessage('Prompt 已生成，可以复制');
  }

  function runDemoGenerate() {
    if (demoTimerRef.current !== null) {
      window.clearTimeout(demoTimerRef.current);
    }
    showInfoMessage(`正在用 ${MOCK_GEN_MODEL_LABEL} 生成…（示例，不调用真实模型）`);
    demoTimerRef.current = window.setTimeout(() => {
      demoTimerRef.current = null;
      const sample = JSON.stringify(GEN_SAMPLE, null, 2);
      setPaste(sample);
      setValidation(validatePastedGeneration(sample));
      showInfoMessage('已填入 3 句示例，请校验后导入');
    }, 900);
  }

  async function copyPrompt() {
    if (!prompt) {
      showErrorMessage('先生成 Prompt');
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('clipboard unavailable');
      }
      await navigator.clipboard.writeText(prompt);
      showSuccessMessage('已复制到剪贴板');
    } catch {
      showErrorMessage('复制失败，请手动全选');
    }
  }

  function toggleTag(tag: string) {
    setTags(previous =>
      previous.includes(tag) ? previous.filter(item => item !== tag) : [...previous, tag]
    );
  }

  function handleValidate() {
    setValidation(validatePastedGeneration(paste));
  }

  function handlePasteChange(value: string) {
    setPaste(value);
    setValidation(null);
  }

  function handleImport() {
    if (!validation || validation.valid.length === 0 || !effectiveBankId || importMutation.isPending) {
      return;
    }
    importMutation.mutate({ bankId: effectiveBankId, items: validation.valid });
  }

  function confirmRollback(reason: string) {
    if (!rollbackTarget) {
      return;
    }
    rollbackMutation.mutate({ batchId: rollbackTarget.batchId, reason });
  }

  const promptMeta = prompt ? `${prompt.length} 字 · 约 ${Math.round(prompt.length / 2)} tokens` : '';

  const batchColumns: ColumnsType<ImportBatchView> = [
    {
      key: 'batch',
      render: (_, batch) => (
        <div className="flex flex-col">
          <span
            className="font-mono"
            title={batch.batchId}
          >
            {batch.batchId.slice(0, 8)} · {bankName(batch.bankId)}
          </span>
          {batch.originalFilename ? (
            <Typography.Text
              className="text-12px"
              type="secondary"
            >
              {batch.originalFilename}
            </Typography.Text>
          ) : null}
        </div>
      ),
      title: '批次'
    },
    {
      key: 'rows',
      render: (_, batch) => `${batch.importedRows || batch.validRows} 句`,
      title: '句数',
      width: 90
    },
    {
      key: 'createdAt',
      render: (_, batch) => {
        const createdAt = batch.createdAt ?? '';
        const time = dayjs(createdAt);
        return (
          <span title={time.isValid() ? time.format('YYYY-MM-DD HH:mm:ss') : undefined}>
            {relativeDayLabel(createdAt)}
          </span>
        );
      },
      title: '时间',
      width: 120
    },
    {
      key: 'status',
      render: (_, batch) => (
        <Tag color={statusTagColor(batch.status)}>
          {IMPORT_STATUS_LABELS[batch.status] ?? batch.status}
        </Tag>
      ),
      title: '状态',
      width: 100
    },
    {
      key: 'actions',
      render: (_, batch) =>
        batch.status === 'COMMITTED' ? (
          <Button
            danger
            disabled={rollbackMutation.isPending}
            onClick={() => setRollbackTarget(batch)}
            size="small"
            type="primary"
          >
            回滚
          </Button>
        ) : (
          <span className="text-secondary">—</span>
        ),
      title: '操作',
      width: 100
    }
  ];

  let batchesContent: ReactNode;
  if (batchesQuery.isPending) {
    batchesContent = (
      <div className="flex items-center gap-8px py-16px">
        <Spin size="small" />
        <Typography.Text type="secondary">正在载入批次…</Typography.Text>
      </div>
    );
  } else if (batchesQuery.isError) {
    batchesContent = (
      <PageError
        error={batchesQuery.error}
        onRetry={() => batchesQuery.refetch().catch(() => undefined)}
        title="最近导入加载失败"
      />
    );
  } else {
    batchesContent = (
      <Table<ImportBatchView>
        columns={batchColumns}
        dataSource={batchesQuery.data.items}
        locale={{
          emptyText:
            '还没有文件导入批次。上传文件导入后会出现在这里；AI 生成的句子入库后直接出现在题库题目列表。'
        }}
        pagination={false}
        rowKey="batchId"
        size="middle"
      />
    );
  }

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title className="mt-0!" level={4}>
        出题
      </Typography.Title>

      <Alert
        description={`「用当前模型生成」只填入固定示例（${MOCK_GEN_MODEL_LABEL}），不会调用真实模型；粘贴校验后的导入、最近批次与回滚会调用真实管理端接口。`}
        showIcon
        title="演示标注：示例，不调用模型"
        type="info"
      />

      <div className="grid gap-16px lg:grid-cols-2">
        <Card
          size="small"
          title="出题需求"
        >
          <div className="flex flex-col gap-12px">
            <Field label="目标 / 场景">
              <Input
                aria-label="目标 / 场景"
                onChange={event => setTarget(event.target.value)}
                placeholder="例：大学生英语四级、出国旅游、高中英语"
                value={target}
              />
            </Field>
            <div className="grid grid-cols-2 gap-12px">
              <Field label="难度">
                <Select
                  aria-label="难度"
                  onChange={value => setLevelId(value)}
                  options={LEVELS.map(level => ({ label: level.label, value: level.id }))}
                  style={{ width: '100%' }}
                  value={levelId}
                />
              </Field>
              <Field label="数量">
                <Select
                  aria-label="数量"
                  onChange={value => setCount(value)}
                  options={COUNT_OPTIONS}
                  style={{ width: '100%' }}
                  value={count}
                />
              </Field>
            </div>
            <Field label="考点">
              <Space
                size={[8, 8]}
                wrap
              >
                {GEN_TAGS.map(tag => {
                  const on = tags.includes(tag);
                  return (
                    <Button
                      aria-pressed={on}
                      key={tag}
                      onClick={() => toggleTag(tag)}
                      size="small"
                      type={on ? 'primary' : 'default'}
                    >
                      {tag}
                    </Button>
                  );
                })}
              </Space>
            </Field>
            <Field label="补充要求（可选）">
              <Input.TextArea
                aria-label="补充要求"
                onChange={event => setExtra(event.target.value)}
                placeholder="例：偏商务场景，句子短一点，少用生僻词"
                rows={3}
                value={extra}
              />
            </Field>
            <Space wrap>
              <Button
                onClick={generatePrompt}
                type="primary"
              >
                生成 Prompt
              </Button>
              <Button onClick={runDemoGenerate}>用当前模型生成</Button>
            </Space>
          </div>
        </Card>

        <Card
          size="small"
          title="Prompt 预览"
        >
          <div className="flex flex-col gap-8px">
            <Input.TextArea
              aria-label="Prompt 预览"
              className="font-mono"
              placeholder="填好左侧，点「生成 Prompt」"
              readOnly
              rows={18}
              value={prompt}
            />
            <div className="flex flex-wrap items-center justify-between gap-8px">
              <Typography.Text
                className="font-mono text-12px"
                type="secondary"
              >
                {promptMeta}
              </Typography.Text>
              <Button onClick={() => copyPrompt().catch(() => undefined)}>复制 Prompt</Button>
            </div>
            <Typography.Paragraph
              className="mb-0! text-12px"
              type="secondary"
            >
              复制到任意免费 AI，拿到 JSON 后粘贴到下方校验。也可以点「用当前模型生成」直接填入示例（不调用模型）。
            </Typography.Paragraph>
          </div>
        </Card>
      </div>

      <Card
        size="small"
        title="粘贴 AI 返回的 JSON"
      >
        <div className="flex flex-col gap-12px">
          <div className="flex flex-wrap items-center gap-8px">
            <span className="text-13px font-600">目标题库</span>
            {banksQuery.isError ? (
              <div
                className="flex-1"
                style={{ minWidth: 280 }}
              >
                <PageError
                  error={banksQuery.error}
                  onRetry={() => banksQuery.refetch().catch(() => undefined)}
                  title="题库加载失败"
                />
              </div>
            ) : (
              <Select
                aria-label="导入目标题库"
                disabled={banksQuery.isPending}
                loading={banksQuery.isPending}
                onChange={value => setTargetBankId(value ?? '')}
                options={availableBanks.map(bank => ({ label: bank.name, value: bank.id }))}
                placeholder={banksQuery.isPending ? '正在载入题库…' : '暂无可导入题库'}
                style={{ minWidth: 240 }}
                value={effectiveBankId || undefined}
              />
            )}
          </div>
          <Input.TextArea
            aria-label="粘贴 JSON"
            className="font-mono"
            onChange={event => handlePasteChange(event.target.value)}
            placeholder='[{"zh":"…","ref":"…","chunks":[…],"blank":[1],"tags":["搭配"],"level":"CET4"}]'
            rows={6}
            value={paste}
          />
          <div className="flex flex-wrap items-center justify-between gap-8px">
            <Button onClick={handleValidate}>校验并预览</Button>
            <Typography.Text
              className="font-mono text-12px"
              type="secondary"
            >
              {validation ? `解析 ${validation.rows.length} 行 · ${validation.valid.length} 行通过` : ''}
            </Typography.Text>
          </div>
          {validation ? (
            <>
              <Table<GenRowResult>
                columns={VALIDATION_COLUMNS}
                dataSource={validation.rows}
                locale={{ emptyText: '没有可校验的行' }}
                pagination={false}
                rowKey="row"
                size="small"
              />
              <div className="flex flex-wrap items-center justify-between gap-12px">
                <Typography.Text
                  className="font-mono text-12px"
                  type="secondary"
                >
                  {validation.valid.length} 行通过
                </Typography.Text>
                <Button
                  disabled={
                    validation.valid.length === 0 || !effectiveBankId || importMutation.isPending
                  }
                  loading={importMutation.isPending}
                  onClick={handleImport}
                  type="primary"
                >
                  导入通过的句子
                </Button>
              </div>
            </>
          ) : null}
        </div>
      </Card>

      <Card
        size="small"
        title="最近导入"
      >
        {batchesContent}
      </Card>

      <ReasonDialog
        busy={rollbackMutation.isPending}
        confirmText="确认"
        description={
          rollbackTarget
            ? `将把批次 ${rollbackTarget.batchId.slice(0, 8)} 导入的 ${rollbackTarget.importedRows} 句移入回收站；审计会记录原因。`
            : ''
        }
        onCancel={() => {
          if (!rollbackMutation.isPending) {
            setRollbackTarget(null);
          }
        }}
        onConfirm={confirmRollback}
        open={rollbackTarget !== null}
        options={ROLLBACK_REASONS}
        title="回滚导入批次"
      />
    </div>
  );
}
