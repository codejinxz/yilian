import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Spin, Typography } from 'antd';
import { useEffect, useState } from 'react';

import { showErrorMessage, showSuccessMessage } from '@/config';
import { PageError } from '@/features/admin-shared/components/page-error';
import { getErrorMessage } from '@/features/admin-shared/error';
import {
  type LlmConfig,
  type LlmProvider,
  type LlmProviderCreateInput,
  type LlmProviderUpdateInput,
  type PromptVersion,
  activateLlmProvider,
  activatePromptVersion,
  createLlmProvider,
  deleteLlmProvider,
  getLlmConfig,
  getLlmProviders,
  getLlmUsage,
  getPromptVersions,
  registerPromptVersion,
  updateLlmConfig,
  updateLlmProvider
} from '@/service/api/llm';

import { BudgetSection } from './components/budget-section';
import { ConfirmModal } from './components/confirm-modal';
import { LlmConfigCard } from './components/llm-config-card';
import {
  type BudgetFormState,
  type LegacyFormState,
  PAGE_NOTE,
  PROMPT_NAME_LABELS,
  type PromptFormState,
  type ProviderFormModel,
  type ProviderFormState,
  budgetFormFromConfig,
  budgetPassthrough,
  modelsQueryKeys,
  providerFormStateFor,
  sameBudgetForm
} from './components/model-constants';
import { buildBudgetPayload, buildProviderPayload, validatePromptForm } from './components/model-logic';
import { PromptRegisterDrawer } from './components/prompt-register-drawer';
import { PromptSection } from './components/prompt-section';
import { ProviderFormDrawer } from './components/provider-form-drawer';
import { ProviderSection } from './components/provider-section';
import { AiFeatureSection, TaskRoutingSection } from './components/static-sections';
import { UsageSection } from './components/usage-section';

/**
 * 把请求错误转换为可展示提示；后端信封文案优先。
 * @param error 捕获到的错误
 */
function handleError(error: unknown) {
  showErrorMessage(getErrorMessage(error, '操作失败，请稍后重试'));
}

/**
 * 模型页：答疑 LLM 配置、Provider 目录、AI 功能占位、Prompt 版本治理、
 * 本月用量与预算定价；配置写操作按状态型字段语义透传预算与定价。
 * @returns 页面内容
 */
export default function ModelsPage() {
  const queryClient = useQueryClient();

  const configQuery = useQuery({
    queryFn: ({ signal }) => getLlmConfig(signal),
    queryKey: modelsQueryKeys.config
  });
  const providersQuery = useQuery({
    queryFn: ({ signal }) => getLlmProviders(signal),
    queryKey: modelsQueryKeys.providers
  });
  const usageQuery = useQuery({
    queryFn: ({ signal }) => getLlmUsage(signal),
    queryKey: modelsQueryKeys.usage
  });
  const promptsQuery = useQuery({
    queryFn: ({ signal }) => getPromptVersions({ page: 1, size: 100 }, signal),
    queryKey: modelsQueryKeys.promptList
  });

  const [providerForm, setProviderForm] = useState<ProviderFormModel | null>(null);
  const [deletingProvider, setDeletingProvider] = useState<LlmProvider | null>(null);
  const [legacyForm, setLegacyForm] = useState<LegacyFormState | null>(null);
  const [legacyFormDirty, setLegacyFormDirty] = useState(false);
  const [budgetForm, setBudgetForm] = useState<BudgetFormState | null>(null);
  const [budgetFormDirty, setBudgetFormDirty] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [promptForm, setPromptForm] = useState<PromptFormState | null>(null);
  const [activatingPrompt, setActivatingPrompt] = useState<PromptVersion | null>(null);

  // 非编辑态下表单随服务端配置对齐；用户有未保存输入时保留用户输入。
  useEffect(() => {
    const data = configQuery.data;
    if (!data) {
      return;
    }
    setLegacyForm(prev => {
      if (prev !== null && legacyFormDirty) {
        return prev;
      }
      const next: LegacyFormState = {
        apiKey: '',
        baseUrl: data.baseUrl,
        enabled: data.enabled,
        model: data.model
      };
      if (
        prev !== null &&
        prev.enabled === next.enabled &&
        prev.baseUrl === next.baseUrl &&
        prev.model === next.model &&
        prev.apiKey === ''
      ) {
        return prev;
      }
      return next;
    });
  }, [configQuery.data, legacyFormDirty]);

  // 预算与定价表单同样只在非 dirty 时随服务端配置对齐。
  useEffect(() => {
    const data = configQuery.data;
    if (!data) {
      return;
    }
    setBudgetForm(prev => {
      if (prev !== null && budgetFormDirty) {
        return prev;
      }
      const next = budgetFormFromConfig(data);
      if (prev !== null && sameBudgetForm(prev, next)) {
        return prev;
      }
      return next;
    });
  }, [configQuery.data, budgetFormDirty]);

  const config = configQuery.data;
  const providers = providersQuery.data;
  const activeProvider = providers?.find(provider => provider.active) ?? null;

  function invalidateLlmQueries() {
    queryClient.invalidateQueries({ queryKey: modelsQueryKeys.providers }).catch(() => undefined);
    queryClient.invalidateQueries({ queryKey: modelsQueryKeys.config }).catch(() => undefined);
  }

  function invalidateUsageQuery() {
    queryClient.invalidateQueries({ queryKey: modelsQueryKeys.usage }).catch(() => undefined);
  }

  function invalidatePromptsQuery() {
    queryClient.invalidateQueries({ queryKey: modelsQueryKeys.prompts }).catch(() => undefined);
  }

  /**
   * 配置写成功的统一收口：先落服务端回执缓存，再失效缓存后台校准。
   * @param next 服务端回执的配置视图
   * @param message 成功提示文案
   * @param options.clearLegacyDirty 是否同时解除 legacy 表单编辑态
   */
  function handleConfigSaved(
    next: LlmConfig,
    message: string,
    options: { clearLegacyDirty?: boolean } = {}
  ) {
    queryClient.setQueryData(modelsQueryKeys.config, next);
    if (options.clearLegacyDirty ?? true) {
      setLegacyFormDirty(false);
    }
    invalidateLlmQueries();
    showSuccessMessage(message);
  }

  const toggleMutation = useMutation({
    mutationFn: updateLlmConfig,
    onError: handleError,
    onSuccess: next => {
      handleConfigSaved(
        next,
        next.enabled ? '答疑已启用，练习页「问一问」即时生效' : '答疑已停用，入口随之隐藏'
      );
    }
  });

  const saveConfigMutation = useMutation({
    mutationFn: updateLlmConfig,
    onError: handleError,
    onSuccess: next => {
      handleConfigSaved(
        next,
        next.source === 'custom'
          ? '答疑配置已保存并即时生效'
          : '答疑配置已保存，端点与模型回退环境变量'
      );
    }
  });

  const saveBudgetMutation = useMutation({
    mutationFn: updateLlmConfig,
    onError: handleError,
    onSuccess: next => {
      setBudgetFormDirty(false);
      handleConfigSaved(next, '预算与定价已保存，护栏即时生效', { clearLegacyDirty: false });
      invalidateUsageQuery();
    }
  });

  const createProviderMutation = useMutation({
    mutationFn: (input: LlmProviderCreateInput) => createLlmProvider(input),
    onError: handleError,
    onSuccess: provider => {
      invalidateLlmQueries();
      setProviderForm(null);
      showSuccessMessage(`provider「${provider.name}」已新增，激活后成为答疑数据源`);
    }
  });

  const updateProviderMutation = useMutation({
    mutationFn: (input: { id: string; values: LlmProviderUpdateInput }) =>
      updateLlmProvider(input.id, input.values),
    onError: handleError,
    onSuccess: provider => {
      invalidateLlmQueries();
      setProviderForm(null);
      showSuccessMessage(`provider「${provider.name}」已更新`);
    }
  });

  const activateProviderMutation = useMutation({
    mutationFn: activateLlmProvider,
    onError: handleError,
    onSuccess: provider => {
      invalidateLlmQueries();
      showSuccessMessage(`已激活「${provider.name}」，答疑数据源即时切换`);
    }
  });

  const deleteProviderMutation = useMutation({
    mutationFn: deleteLlmProvider,
    onError: handleError,
    onSuccess: () => {
      invalidateLlmQueries();
      setDeletingProvider(null);
      showSuccessMessage('provider 已从目录移除，其入库密钥一并删除（环境变量密钥未改动）');
    }
  });

  const registerPromptMutation = useMutation({
    mutationFn: registerPromptVersion,
    onError: handleError,
    onSuccess: prompt => {
      invalidatePromptsQuery();
      setPromptForm(null);
      showSuccessMessage(
        `「${PROMPT_NAME_LABELS[prompt.name] ?? prompt.name}」v${prompt.version} 已登记为候选版本，激活后生效`
      );
    }
  });

  const activatePromptMutation = useMutation({
    mutationFn: activatePromptVersion,
    onError: handleError,
    onSuccess: prompt => {
      invalidatePromptsQuery();
      setActivatingPrompt(null);
      showSuccessMessage(
        `「${PROMPT_NAME_LABELS[prompt.name] ?? prompt.name}」已切换到 v${prompt.version}，即时生效`
      );
    }
  });

  function handleLegacyChange(next: LegacyFormState) {
    setLegacyForm(next);
    setLegacyFormDirty(true);
  }

  function handleBudgetChange(next: BudgetFormState) {
    setBudgetForm(next);
    setBudgetFormDirty(true);
  }

  function handleToggle() {
    if (!config) {
      return;
    }
    if (activeProvider) {
      toggleMutation.mutate({ enabled: !config.enabled, ...budgetPassthrough(config) });
      return;
    }
    toggleMutation.mutate({
      baseUrl: legacyForm?.baseUrl.trim() ?? '',
      enabled: !config.enabled,
      model: legacyForm?.model.trim() ?? '',
      ...budgetPassthrough(config)
    });
  }

  function handleSaveConfig() {
    if (!config || !legacyForm) {
      return;
    }
    saveConfigMutation.mutate({
      apiKey: legacyForm.apiKey.trim() || undefined,
      baseUrl: legacyForm.baseUrl.trim(),
      enabled: legacyForm.enabled,
      model: legacyForm.model.trim(),
      ...budgetPassthrough(config)
    });
  }

  function handleResetConfirm() {
    if (!config || !legacyForm) {
      return;
    }
    setResetConfirmOpen(false);
    saveConfigMutation.mutate({
      baseUrl: '',
      clearKey: true,
      enabled: legacyForm.enabled,
      model: '',
      ...budgetPassthrough(config)
    });
  }

  function handleBudgetSubmit() {
    if (!config || !budgetForm) {
      return;
    }
    const result = buildBudgetPayload({
      config,
      directoryActive: activeProvider !== null,
      form: budgetForm,
      legacyForm
    });
    if ('error' in result) {
      showErrorMessage(result.error);
      return;
    }
    saveBudgetMutation.mutate(result.input);
  }

  function handleProviderSubmit() {
    if (!providerForm) {
      return;
    }
    const result = buildProviderPayload(providerForm);
    if ('error' in result) {
      showErrorMessage(result.error);
      return;
    }
    if (result.mode === 'create') {
      createProviderMutation.mutate(result.input);
      return;
    }
    updateProviderMutation.mutate({ id: result.id, values: result.values });
  }

  function handleProviderStateChange(state: ProviderFormState) {
    setProviderForm(current => (current ? { ...current, state } : current));
  }

  function handlePromptSubmit() {
    if (!promptForm) {
      return;
    }
    const error = validatePromptForm(promptForm);
    if (error) {
      showErrorMessage(error);
      return;
    }
    registerPromptMutation.mutate({ content: promptForm.content, name: promptForm.name });
  }

  function renderBody() {
    if (configQuery.isPending || providersQuery.isPending) {
      return (
        <div className="flex justify-center py-32px">
          <Spin size="large" />
        </div>
      );
    }
    if (configQuery.isError) {
      return (
        <PageError
          error={configQuery.error}
          onRetry={() => configQuery.refetch().catch(() => undefined)}
          title="模型配置加载失败"
        />
      );
    }
    if (providersQuery.isError) {
      return (
        <PageError
          error={providersQuery.error}
          onRetry={() => providersQuery.refetch().catch(() => undefined)}
          title="Provider 目录加载失败"
        />
      );
    }
    if (!config || !providers) {
      return null;
    }
    const providerBusy =
      createProviderMutation.isPending ||
      updateProviderMutation.isPending ||
      activateProviderMutation.isPending ||
      deleteProviderMutation.isPending;

    return (
      <>
        <LlmConfigCard
          activeProvider={activeProvider}
          config={config}
          legacyForm={legacyForm}
          onLegacyChange={handleLegacyChange}
          onReset={() => setResetConfirmOpen(true)}
          onSave={handleSaveConfig}
          onToggle={handleToggle}
          savePending={saveConfigMutation.isPending}
          togglePending={toggleMutation.isPending}
        />
        <ProviderSection
          busy={providerBusy}
          config={config}
          onActivate={provider => activateProviderMutation.mutate(provider.id)}
          onCreate={() => setProviderForm({ mode: 'create', state: providerFormStateFor() })}
          onDelete={provider => setDeletingProvider(provider)}
          onEdit={provider => setProviderForm({ mode: 'edit', state: providerFormStateFor(provider) })}
          providers={providers}
        />
        <AiFeatureSection
          activeProvider={activeProvider}
          config={config}
        />
        <TaskRoutingSection />
        <PromptSection
          activatePending={activatePromptMutation.isPending}
          data={promptsQuery.data}
          error={promptsQuery.error}
          isError={promptsQuery.isError}
          isPending={promptsQuery.isPending}
          onActivate={prompt => setActivatingPrompt(prompt)}
          onOpenRegister={() => setPromptForm({ content: '', name: 'review' })}
          onRetry={() => promptsQuery.refetch().catch(() => undefined)}
        />
        <UsageSection
          data={usageQuery.data}
          error={usageQuery.error}
          isError={usageQuery.isError}
          isPending={usageQuery.isPending}
          onRetry={() => usageQuery.refetch().catch(() => undefined)}
        />
        <BudgetSection
          form={budgetForm}
          onChange={handleBudgetChange}
          onSubmit={handleBudgetSubmit}
          pending={saveBudgetMutation.isPending}
        />
        <ProviderFormDrawer
          form={providerForm}
          onClose={() => setProviderForm(null)}
          onStateChange={handleProviderStateChange}
          onSubmit={handleProviderSubmit}
          submitting={createProviderMutation.isPending || updateProviderMutation.isPending}
        />
        <PromptRegisterDrawer
          form={promptForm}
          onChange={setPromptForm}
          onClose={() => setPromptForm(null)}
          onSubmit={handlePromptSubmit}
          submitting={registerPromptMutation.isPending}
        />
        <ConfirmModal
          danger
          description={
            deletingProvider
              ? `从目录移除「${deletingProvider.name}」（${deletingProvider.id}）？其入库密钥一并删除（环境变量密钥不改动）；激活中的 provider 不能删除。`
              : ''
          }
          loading={deleteProviderMutation.isPending}
          okText="删除"
          onCancel={() => setDeletingProvider(null)}
          onOk={() => {
            if (deletingProvider) {
              deleteProviderMutation.mutate(deletingProvider.id);
            }
          }}
          open={deletingProvider !== null}
          title="删除 provider"
        />
        <ConfirmModal
          description="清除端点与模型的覆盖值，并删除已录入的答疑 API 密钥（如仅走环境变量则无入库密钥可删）；生效值回退 YILIAN_LLM_* 环境变量，答疑开关保持不变。"
          okText="重置"
          onCancel={() => setResetConfirmOpen(false)}
          onOk={handleResetConfirm}
          open={resetConfirmOpen}
          title="重置为环境默认"
        />
        <ConfirmModal
          description={
            activatingPrompt
              ? `把「${PROMPT_NAME_LABELS[activatingPrompt.name] ?? activatingPrompt.name}」切换到 v${activatingPrompt.version}？当前启用版本将降为候选；激活即时生效，无需重启。改动写入操作日志。`
              : ''
          }
          loading={activatePromptMutation.isPending}
          okText="激活"
          onCancel={() => setActivatingPrompt(null)}
          onOk={() => {
            if (activatingPrompt) {
              activatePromptMutation.mutate(activatingPrompt.id);
            }
          }}
          open={activatingPrompt !== null}
          title="激活 Prompt 版本"
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-16px">
      <Typography.Title
        className="mt-0!"
        level={4}
      >
        模型
      </Typography.Title>
      <Typography.Paragraph className="mb-0! font-mono text-12px text-secondary">
        {PAGE_NOTE}
      </Typography.Paragraph>
      {renderBody()}
    </div>
  );
}
