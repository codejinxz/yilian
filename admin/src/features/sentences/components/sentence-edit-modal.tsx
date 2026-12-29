import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Input, Modal, Select, Space, Typography } from 'antd';
import type { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { showErrorMessage, showSuccessMessage } from '@/config';
import { CONTENT_STATUS_LABELS, LEVELS, getErrorMessage } from '@/features/admin-shared';
import { ReasonDialog } from '@/features/admin-shared/components';
import { type AdminSentence, updateSentenceDetail, updateSentenceStatus } from '@/service/api';

const DELETE_REASON_OPTIONS = ['内容有误', '重复'] as const;

/** 题目编辑弹窗需要的最小题库选项。 */
export interface SentenceEditBankOption {
  id: string;
  name: string;
}

/** 共享题目编辑弹窗属性。 */
export interface SentenceEditModalProps {
  banks: SentenceEditBankOption[];
  onClose: () => void;
  sentence: AdminSentence;
}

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
 * 把中英文逗号或顿号分隔的标签文本解析为数组。
 * @param value 标签输入文本
 * @returns 去空白并过滤空项后的标签数组
 */
function parseTags(value: string): string[] {
  return value
    .split(/[，,、]/u)
    .map(tag => tag.trim())
    .filter(tag => tag !== '');
}

/**
 * 题目编辑弹窗：中文、难度、标签、解析、所属题库与状态可改，参考译文与语块只读。
 * 保存走行内编辑接口并保留固定原因；删除走原因弹窗后流转到回收站。
 * @param props 弹窗属性
 */
export function SentenceEditModal({ banks, onClose, sentence }: SentenceEditModalProps) {
  const queryClient = useQueryClient();
  const [zh, setZh] = useState(sentence.zh ?? '');
  const [level, setLevel] = useState(sentence.level ?? 'CUSTOM');
  const [tagsInput, setTagsInput] = useState((sentence.tags ?? []).join('，'));
  const [note, setNote] = useState(sentence.note ?? '');
  const [bankId, setBankId] = useState(sentence.bankId);
  const [status, setStatus] = useState<AdminSentence['status']>(sentence.status);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const saveMutation = useMutation({
    mutationFn: () =>
      updateSentenceDetail(sentence.id, {
        bankId,
        level,
        note: note.trim(),
        reason: '编辑题目',
        status,
        tags: parseTags(tagsInput),
        zh: zh.trim()
      }),
    onError: error => {
      const message = getErrorMessage(error, '保存失败');
      setFormError(message);
      showErrorMessage(message);
    },
    onSuccess: () => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      showSuccessMessage('已保存');
      onClose();
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (reason: string) => updateSentenceStatus(sentence.id, { reason, status: 'RECYCLED' }),
    onError: error => {
      const message = getErrorMessage(error, '操作失败');
      setFormError(message);
      showErrorMessage(message);
    },
    onSuccess: () => {
      invalidateContentQueries(queryClient).catch(() => undefined);
      showSuccessMessage('已移入回收站');
      onClose();
    }
  });

  /** 保存前做前端校验，失败时保留输入并在弹窗内提示。 */
  function handleSave() {
    const trimmedZh = zh.trim();
    if (trimmedZh.length < 4 || trimmedZh.length > 255) {
      setFormError('中文需 4–255 个字符');
      return;
    }
    if (note.trim().length > 1000) {
      setFormError('解析最多 1000 个字符');
      return;
    }
    if (bankId === '') {
      setFormError('请选择所属题库');
      return;
    }
    setFormError(null);
    saveMutation.mutate();
  }

  /** 确认删除前关闭原因弹窗，再由写操作失败时保留编辑弹窗与输入。 */
  function handleDeleteConfirm(reason: string) {
    setDeleteDialogOpen(false);
    deleteMutation.mutate(reason);
  }

  const busy = saveMutation.isPending || deleteMutation.isPending;

  return (
    <Modal
      closable={!busy}
      footer={
        <div className="flex items-center justify-between">
          <Button
            danger
            disabled={busy}
            loading={deleteMutation.isPending}
            onClick={() => setDeleteDialogOpen(true)}
            type="text"
          >
            删除
          </Button>
          <Space>
            <Button disabled={busy} onClick={onClose} type="default">
              取消
            </Button>
            <Button loading={saveMutation.isPending} onClick={handleSave} type="primary">
              保存
            </Button>
          </Space>
        </div>
      }
      keyboard={!busy}
      mask={{ closable: false }}
      onCancel={onClose}
      open
      title={`编辑题目 · ${sentence.id.slice(0, 10)}`}
    >
      <div className="flex flex-col gap-12px">
        {formError ? <Alert showIcon title={formError} type="error" /> : null}
        <div>
          <Typography.Text strong>中文</Typography.Text>
          <Input
            aria-label="中文原句"
            maxLength={255}
            onChange={event => setZh(event.target.value)}
            value={zh}
          />
        </div>
        <div>
          <Typography.Text strong>难度</Typography.Text>
          <Select
            aria-label="难度"
            onChange={value => setLevel(value)}
            options={LEVELS.map(item => ({ label: item.label, value: item.id }))}
            style={{ width: '100%' }}
            value={level}
          />
        </div>
        <div>
          <Typography.Text strong>标签（逗号或顿号分隔）</Typography.Text>
          <Input
            aria-label="标签"
            onChange={event => setTagsInput(event.target.value)}
            placeholder="例如：时态，搭配"
            value={tagsInput}
          />
        </div>
        <div>
          <Typography.Text strong>所属题库</Typography.Text>
          <Select
            aria-label="所属题库"
            onChange={value => setBankId(value)}
            options={banks.map(bank => ({ label: bank.name, value: bank.id }))}
            style={{ width: '100%' }}
            value={bankId || undefined}
          />
        </div>
        <div>
          <Typography.Text strong>状态</Typography.Text>
          <Select
            aria-label="状态"
            onChange={value => setStatus(value as AdminSentence['status'])}
            options={[
              { label: CONTENT_STATUS_LABELS.PUBLISHED, value: 'PUBLISHED' },
              { label: CONTENT_STATUS_LABELS.DISABLED, value: 'DISABLED' }
            ]}
            style={{ width: '100%' }}
            value={status}
          />
        </div>
        <div>
          <Typography.Text strong>解析（导入时填写）</Typography.Text>
          <Input.TextArea
            aria-label="解析"
            maxLength={1000}
            onChange={event => setNote(event.target.value)}
            rows={3}
            value={note}
          />
        </div>
        <div>
          <Typography.Text strong>参考译文（只读）</Typography.Text>
          <Typography.Paragraph className="mb-0!" type="secondary">
            {sentence.ref && sentence.ref !== '' ? sentence.ref : '—'}
          </Typography.Paragraph>
          <Typography.Text className="text-12px" type="secondary">
            参考译文与语块只读：直接改译文会破坏 chunks 与 ref 的一致性，结构编辑放在「高级编辑」。
          </Typography.Text>
        </div>
      </div>
      <ReasonDialog
        description="删除后进入回收站，可恢复；已有的复习记录会保留但不再出题。"
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={handleDeleteConfirm}
        open={deleteDialogOpen}
        options={DELETE_REASON_OPTIONS}
        title="删除题目"
      />
    </Modal>
  );
}
