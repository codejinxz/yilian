import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Drawer, Input, Modal, Select, Space, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';

import { showErrorMessage, showInfoMessage, showSuccessMessage, showWarningMessage } from '@/config';
import {
  CONTENT_STATUS_LABELS,
  LEVELS,
  RESERVED_LEVEL_ID,
  getErrorMessage,
  levelLabel,
  statusTagColor
} from '@/features/admin-shared';
import { PageError, ReasonDialog } from '@/features/admin-shared/components';
import { SentenceEditModal } from '@/features/sentences/components/sentence-edit-modal';
import {
  type BankSentence,
  type BankView,
  createAdminBank,
  deleteAdminBank,
  getAdminBankSentences,
  getAdminBanks,
  updateAdminBank,
  updateAdminBankStatus
} from '@/service/api';

import { ImportSection } from './components/import-section';

type ReasonRequest = {
  description: string;
  onConfirm: (reason: string) => void;
  options: readonly string[];
  title: string;
};

type BankFormInput = {
  description: string;
  name: string;
  visibility: 'PRIVATE' | 'PUBLIC';
};

/**
 * 内容写操作成功后失效相关查询：题目/题库/导入/概览/审计缓存一起刷新。
 * @param queryClient TanStack Query 客户端
 * @returns 所有失效请求完成的 Promise
 */
function invalidateContentQueries(queryClient: QueryClient): Promise<unknown> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin', 'sentences'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'banks'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'uploads'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] }),
    queryClient.invalidateQueries({ queryKey: ['overview'] }),
    queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] })
  ]);
}

/**
 * 题库状态标签：使用统一生命周期文案与语义色，回收站额外标注已回收。
 * @param props 状态值
 */
function BankStatusTag({ status }: { status: BankView['status'] }) {
  return (
    <Space size={4}>
      <Tag color={statusTagColor(status)}>{CONTENT_STATUS_LABELS[status] ?? status}</Tag>
      {status === 'RECYCLED' ? <Tag>已回收</Tag> : null}
    </Space>
  );
}

/**
 * 题目行状态后缀：回收站与停用需要额外可见提示。
 * @param status 题目状态
 * @returns 可拼接在元信息后的状态文本
 */
function sentenceStatusNote(status: BankSentence['status']): string {
  if (status === 'RECYCLED') {
    return ' · 已回收';
  }
  if (status === 'DISABLED') {
    return ' · 已停用';
  }
  return '';
}

/**
 * 难度配置演示区：仅在本地增删难度，刷新后恢复，不调用任何服务端接口。
 */
function DifficultyConfigSection() {
  const [levels, setLevels] = useState(LEVELS);
  const [newLevel, setNewLevel] = useState('');

  /** 删除本地演示难度；保留难度「自建」不可删。 */
  function handleRemoveLevel(levelId: string) {
    if (levelId === RESERVED_LEVEL_ID) {
      showWarningMessage('「自建」是保留难度');
      return;
    }
    setLevels(previous => previous.filter(level => level.id !== levelId));
    showInfoMessage('已删除难度（本地演示，刷新后恢复）');
  }

  /** 新增本地演示难度，重复 id 给出提示。 */
  function handleAddLevel() {
    const value = newLevel.trim();
    if (value === '') {
      return;
    }
    const id = value.toUpperCase().replace(/\s+/gu, '_');
    if (levels.some(level => level.id === id)) {
      showWarningMessage('这个难度已存在');
      return;
    }
    setLevels(previous => [...previous, { id, label: value }]);
    setNewLevel('');
    showInfoMessage(`已添加「${value}」（本地演示，刷新后恢复）`);
  }

  return (
    <div className="flex flex-col gap-12px">
      <Typography.Title className="mt-0!" level={5}>
        难度配置
      </Typography.Title>
      <Space className="flex-wrap" wrap>
        {levels.map(level => (
          <Button
            key={level.id}
            onClick={() => handleRemoveLevel(level.id)}
            size="small"
            title={
              level.id === RESERVED_LEVEL_ID
                ? '「自建」是保留难度'
                : '演示：点击直接移除该难度'
            }
            type="default"
          >
            {level.label}
            {level.id === RESERVED_LEVEL_ID ? '' : ' ×'}
          </Button>
        ))}
      </Space>
      <Space className="flex-wrap" wrap>
        <Input
          aria-label="新增难度"
          onChange={event => setNewLevel(event.target.value)}
          onPressEnter={handleAddLevel}
          placeholder="新增难度，如 GRE"
          style={{ width: 220 }}
          value={newLevel}
        />
        <Button onClick={handleAddLevel} type="default">
          添加
        </Button>
      </Space>
      <Typography.Paragraph className="mb-0!" type="secondary">
        难度会出现在出题表单与导入校验里；还有句子在用的时候不能删。本地演示，刷新后恢复。
      </Typography.Paragraph>
    </div>
  );
}

interface BankFormProps {
  initial?: BankFormInput;
  onCancel: () => void;
  onSubmit: (input: BankFormInput) => void;
  pending: boolean;
  submitLabel: string;
}

/**
 * 新建/编辑题库表单：名称必填 1–128、说明可空 ≤500；说明空串原样透传以支持清空。
 * @param props 初始值、提交与取消回调
 */
function BankForm({ initial, onCancel, onSubmit, pending, submitLabel }: BankFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [visibility, setVisibility] = useState<'PRIVATE' | 'PUBLIC'>(
    initial?.visibility ?? 'PRIVATE'
  );
  const [error, setError] = useState<string | null>(null);

  /** 校验名称与说明；通过后把去空白后的值交给调用方。 */
  function handleSubmit() {
    const trimmedName = name.trim();
    if (trimmedName === '') {
      setError('请填写题库名称');
      return;
    }
    if (trimmedName.length > 128) {
      setError('题库名称最多 128 个字符');
      return;
    }
    const trimmedDescription = description.trim();
    if (trimmedDescription.length > 500) {
      setError('说明最多 500 个字符');
      return;
    }
    setError(null);
    onSubmit({ description: trimmedDescription, name: trimmedName, visibility });
  }

  return (
    <div className="flex flex-col gap-12px">
      {error ? <Alert showIcon title={error} type="error" /> : null}
      <div>
        <Typography.Text strong>名称</Typography.Text>
        <Input
          aria-label="题库名称"
          maxLength={128}
          onChange={event => setName(event.target.value)}
          placeholder="例：商务邮件常用句"
          value={name}
        />
      </div>
      <div>
        <Typography.Text strong>说明</Typography.Text>
        <Input
          aria-label="题库说明"
          maxLength={500}
          onChange={event => setDescription(event.target.value)}
          placeholder="一句话说明用途（可空）"
          value={description}
        />
      </div>
      <div>
        <Typography.Text strong>可见性</Typography.Text>
        <Select
          aria-label="可见性"
          onChange={value => setVisibility(value)}
          options={[
            { label: '私有', value: 'PRIVATE' },
            { label: '公开', value: 'PUBLIC' }
          ]}
          style={{ width: '100%' }}
          value={visibility}
        />
      </div>
      <Space className="justify-end">
        <Button disabled={pending} onClick={onCancel} type="default">
          取消
        </Button>
        <Button loading={pending} onClick={handleSubmit} type="primary">
          {submitLabel}
        </Button>
      </Space>
    </div>
  );
}

interface BankReasonDialogProps {
  onClose: () => void;
  request: ReasonRequest | null;
}

/**
 * 题库页原因弹窗：确认后先关闭弹窗，再执行调用方登记的操作。
 * @param props 当前请求与关闭回调
 */
function BankReasonDialog({ onClose, request }: BankReasonDialogProps) {
  if (!request) {
    return null;
  }
  return (
    <ReasonDialog
      description={request.description}
      onCancel={onClose}
      onConfirm={reason => {
        const active = request;
        onClose();
        active.onConfirm(reason);
      }}
      open
      options={request.options}
      title={request.title}
    />
  );
}

interface BankDrawerProps {
  bank: BankView;
  deletePending: boolean;
  onClose: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onToggle: (status: 'DISABLED' | 'PUBLISHED') => void;
  togglePending: boolean;
}

/**
 * 题库抽屉：展示题库字段与操作，加载该题库题目列表并支持行内编辑。
 * @param props 题库对象与操作回调
 */
function BankDrawer({
  bank,
  deletePending,
  onClose,
  onDelete,
  onEdit,
  onToggle,
  togglePending
}: BankDrawerProps) {
  const [managing, setManaging] = useState<BankSentence | null>(null);
  const sentencesQuery = useQuery({
    queryFn: ({ signal }) => getAdminBankSentences(bank.id, { page: 1, size: 20 }, signal),
    queryKey: ['admin', 'sentences', 'bank', bank.id, { page: 1, size: 20 }],
    retry: false
  });
  const banksQuery = useQuery({
    queryFn: ({ signal }) => getAdminBanks({ page: 1, size: 100 }, signal),
    queryKey: ['admin', 'banks', 'options'],
    retry: false
  });

  const records = sentencesQuery.data?.items ?? [];
  const isOfficial = bank.id === '1';
  const restoreAction = bank.status === 'DISABLED' || bank.status === 'RECYCLED';
  const toggleLabel = restoreAction ? '恢复' : '停用';
  const visibilityLabel = bank.visibility === 'PUBLIC' ? '公开' : '私有';

  return (
    <>
      <Drawer onClose={onClose} open size={560} title={bank.name}>
        <div className="flex flex-col gap-16px">
          <div className="flex flex-col gap-6px">
            <Typography.Text>
              说明：{bank.description && bank.description !== '' ? bank.description : '—'}
            </Typography.Text>
            <Typography.Text>句数：{bank.sentenceCount}</Typography.Text>
            <Space size={8}>
              <Typography.Text>可见性：</Typography.Text>
              <Tag color={bank.visibility === 'PUBLIC' ? 'blue' : 'default'}>{visibilityLabel}</Tag>
            </Space>
            <Space size={8}>
              <Typography.Text>状态：</Typography.Text>
              <BankStatusTag status={bank.status} />
            </Space>
            <Typography.Text type="secondary">题库 ID：{bank.id}</Typography.Text>
          </div>

          <Space className="flex-wrap" wrap>
            <Button disabled title="请前往学员端练习" type="link">
              在这个题库练习
            </Button>
            <Button onClick={onEdit} type="link">
              编辑
            </Button>
            <Button
              disabled={isOfficial || togglePending}
              onClick={() => onToggle(restoreAction ? 'PUBLISHED' : 'DISABLED')}
              type="link"
            >
              {toggleLabel}
            </Button>
            <Button danger disabled={isOfficial || deletePending} onClick={onDelete} type="link">
              删除
            </Button>
          </Space>

          {isOfficial ? (
            <Typography.Text type="secondary">官方题库不可停用、不可删除。</Typography.Text>
          ) : null}

          <div className="flex flex-col gap-8px">
            <Typography.Title className="mt-0!" level={5}>
              题目
            </Typography.Title>
            {sentencesQuery.isPending ? (
              <Space align="center">
                <Spin size="small" />
                <Typography.Text type="secondary">正在载入题目…</Typography.Text>
              </Space>
            ) : null}
            {sentencesQuery.isError ? (
              <PageError
                error={sentencesQuery.error}
                onRetry={() => sentencesQuery.refetch().catch(() => undefined)}
                title="题目加载失败"
              />
            ) : null}
            {!sentencesQuery.isPending &&
            !sentencesQuery.isError &&
            records.length === 0 ? (
              <Typography.Text type="secondary">这个题库还没有句子。</Typography.Text>
            ) : null}
            {records.map(sentence => (
              <div
                className="flex items-baseline justify-between gap-12px border-b border-dashed py-8px"
                key={sentence.id}
              >
                <div className="min-w-0">
                  <Typography.Text>{sentence.zh && sentence.zh !== '' ? sentence.zh : '—'}</Typography.Text>
                  <Typography.Text className="block font-mono text-12px" type="secondary">
                    {levelLabel(sentence.level)} ·{' '}
                    {(sentence.tags ?? []).length > 0
                      ? (sentence.tags ?? []).join(' / ')
                      : '无标签'}{' '}
                    · 挖 {(sentence.blank ?? []).length} 空
                    {sentenceStatusNote(sentence.status)}
                  </Typography.Text>
                </div>
                {sentence.status === 'RECYCLED' ? null : (
                  <Button onClick={() => setManaging(sentence)} size="small" type="link">
                    编辑
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      </Drawer>
      {managing ? (
        <SentenceEditModal
          banks={(banksQuery.data?.items ?? []).map(item => ({ id: item.id, name: item.name }))}
          key={managing.id}
          onClose={() => setManaging(null)}
          sentence={{ ...managing, bankId: bank.id }}
        />
      ) : null}
    </>
  );
}

/**
 * 题库页：题库列表与 CRUD、抽屉题目管理、本地演示难度配置与导入区。
 * 官方题库不可停用或删除；难度配置仅本地演示，刷新后恢复。
 */
export default function BanksPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<BankView | null>(null);
  const [drawerBank, setDrawerBank] = useState<BankView | null>(null);
  const [reasonRequest, setReasonRequest] = useState<ReasonRequest | null>(null);

  const banksQuery = useQuery({
    queryFn: ({ signal }) => getAdminBanks({ page, size }, signal),
    queryKey: ['admin', 'banks', 'list', { page, size }],
    retry: false
  });

  const createMutation = useMutation({
    mutationFn: (input: BankFormInput) => createAdminBank(input),
    onError: error => showErrorMessage(getErrorMessage(error, '创建失败')),
    onSuccess: bank => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      setCreating(false);
      showSuccessMessage(`已创建「${bank.name}」`);
    }
  });

  const editMutation = useMutation({
    mutationFn: (input: { bankId: string; form: BankFormInput }) =>
      updateAdminBank(input.bankId, input.form),
    onError: error => showErrorMessage(getErrorMessage(error, '保存失败')),
    onSuccess: bank => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      setEditing(null);
      showSuccessMessage(`已保存「${bank.name}」`);
    }
  });

  const toggleMutation = useMutation({
    mutationFn: (input: { bankId: string; reason: string; status: 'DISABLED' | 'PUBLISHED' }) =>
      updateAdminBankStatus(input.bankId, { reason: input.reason, status: input.status }),
    onError: error => showErrorMessage(getErrorMessage(error, '操作失败')),
    onSuccess: bank => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      setDrawerBank(null);
      showSuccessMessage(`已${bank.status === 'DISABLED' ? '停用' : '恢复'}「${bank.name}」`);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (input: { bankId: string; reason: string }) =>
      deleteAdminBank(input.bankId, { reason: input.reason }),
    onError: error => showErrorMessage(getErrorMessage(error, '操作失败')),
    onSuccess: () => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      setDrawerBank(null);
      showSuccessMessage('已删除（可从服务端回收）');
    }
  });

  const banks = banksQuery.data?.items ?? [];

  function handleTableChange(nextPage: number, nextSize: number) {
    const currentSize = banksQuery.data?.size ?? size;
    if (nextSize !== undefined && nextSize !== currentSize) {
      setSize(nextSize);
      setPage(1);
      return;
    }
    setPage(nextPage);
  }

  function handleShowSizeChange(_current: number, nextSize: number) {
    setSize(nextSize);
    setPage(1);
  }

  /** 删除非官方题库前弹原因框，确认后调用软删接口。 */
  function openDelete(bank: BankView) {
    if (bank.id === '1') {
      showWarningMessage('官方题库不能删除');
      return;
    }
    setReasonRequest({
      description: '删除后不再出现在练习和导入目标里，句子保留但不参与出题。',
      onConfirm: reason =>
        deleteMutation.mutate({
          bankId: bank.id,
          reason
        }),
      options: ['不再使用', '重复创建'],
      title: '删除题库'
    });
  }

  /** 停用或恢复非官方题库前弹原因框，确认后调用状态接口。 */
  function openToggle(bank: BankView, status: 'DISABLED' | 'PUBLISHED') {
    if (bank.id === '1') {
      showWarningMessage('官方题库不能停用');
      return;
    }
    const isStop = status === 'DISABLED';
    setReasonRequest({
      description: isStop
        ? '停用后不再出现在练习与导入目标里，句子保留。'
        : '恢复后该题库重新参与练习与出题。',
      onConfirm: reason =>
        toggleMutation.mutate({
          bankId: bank.id,
          reason,
          status
        }),
      options: ['不再使用', '误操作恢复'],
      title: isStop ? '停用题库' : '恢复题库'
    });
  }

  const columns: ColumnsType<BankView> = [
    {
      dataIndex: 'name',
      key: 'name',
      title: '名称'
    },
    {
      dataIndex: 'description',
      key: 'description',
      render: (value: string | null) => (value && value !== '' ? value : '—'),
      title: '说明'
    },
    {
      dataIndex: 'sentenceCount',
      key: 'sentenceCount',
      title: '句数',
      width: 80
    },
    {
      dataIndex: 'visibility',
      key: 'visibility',
      render: (value: BankView['visibility']) => (
        <Tag color={value === 'PUBLIC' ? 'blue' : 'default'}>
          {value === 'PUBLIC' ? '公开' : '私有'}
        </Tag>
      ),
      title: '可见性',
      width: 100
    },
    {
      dataIndex: 'status',
      key: 'status',
      render: (status: BankView['status']) => <BankStatusTag status={status} />,
      title: '状态',
      width: 150
    },
    {
      key: 'actions',
      render: (_, record) => (
        <Button onClick={() => setDrawerBank(record)} size="small" type="link">
          {record.visibility === 'PUBLIC' ? '查看' : '管理'}
        </Button>
      ),
      title: '操作',
      width: 100
    }
  ];

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title className="mt-0!" level={4}>
        题库
      </Typography.Title>

      <div className="flex flex-col gap-12px">
        <div className="flex items-center justify-between">
          <Typography.Title className="mt-0!" level={5}>
            现有题库
          </Typography.Title>
          <Button onClick={() => setCreating(true)} type="primary">
            新建
          </Button>
        </div>
        {banksQuery.isError ? (
          <PageError
            error={banksQuery.error}
            onRetry={() => banksQuery.refetch().catch(() => undefined)}
            title="题库加载失败"
          />
        ) : (
          <Table<BankView>
            columns={columns}
            dataSource={banks}
            loading={banksQuery.isPending || banksQuery.isFetching}
            locale={{ emptyText: '还没有题库，先新建一个。' }}
            pagination={{
              current: banksQuery.data?.page ?? page,
              onChange: handleTableChange,
              onShowSizeChange: handleShowSizeChange,
              pageSize: banksQuery.data?.size ?? size,
              showSizeChanger: true,
              showTotal: total => `共 ${total} 个题库`,
              total: banksQuery.data?.total ?? 0
            }}
            rowKey="id"
            scroll={{ x: 820 }}
            size="middle"
          />
        )}
      </div>

      <DifficultyConfigSection />

      <div className="flex flex-col gap-12px">
        <Typography.Title className="mt-0!" level={5}>
          导入
        </Typography.Title>
        <ImportSection />
      </div>

      {creating ? (
        <Modal
          footer={null}
          mask={{ closable: false }}
          onCancel={() => setCreating(false)}
          open
          title="新建题库"
        >
          <BankForm
            key="create"
            onCancel={() => setCreating(false)}
            onSubmit={input => createMutation.mutate(input)}
            pending={createMutation.isPending}
            submitLabel="创建"
          />
        </Modal>
      ) : null}

      {editing ? (
        <Modal
          footer={null}
          mask={{ closable: false }}
          onCancel={() => setEditing(null)}
          open
          title="编辑题库"
        >
          <BankForm
            initial={{
              description: editing.description ?? '',
              name: editing.name,
              visibility: editing.visibility
            }}
            key={editing.id}
            onCancel={() => setEditing(null)}
            onSubmit={form => editMutation.mutate({ bankId: editing.id, form })}
            pending={editMutation.isPending}
            submitLabel="保存"
          />
        </Modal>
      ) : null}

      {drawerBank ? (
        <BankDrawer
          bank={drawerBank}
          deletePending={deleteMutation.isPending}
          key={drawerBank.id}
          onClose={() => setDrawerBank(null)}
          onDelete={() => openDelete(drawerBank)}
          onEdit={() => {
            const bank = drawerBank;
            setDrawerBank(null);
            setEditing(bank);
          }}
          onToggle={status => openToggle(drawerBank, status)}
          togglePending={toggleMutation.isPending}
        />
      ) : null}

      <BankReasonDialog onClose={() => setReasonRequest(null)} request={reasonRequest} />
    </div>
  );
}
