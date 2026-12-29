import { z } from 'zod';

import { idSchema, isoDateTimeSchema, llmProtocolSchema, pageResponseSchema } from '@/service/api/common';

/** 对话协议 wire 值。 */
export type LlmProtocol = z.infer<typeof llmProtocolSchema>;

/** 模型定价：每百万 token 的输入与输出人民币单价。 */
export const llmModelPricingSchema = z.object({
  inputPerMillionCny: z.number(),
  outputPerMillionCny: z.number()
});

/** 从 llmModelPricingSchema 推导出的模型定价类型。 */
export type LlmModelPricing = z.infer<typeof llmModelPricingSchema>;

/** 模型定价表：模型名与用量快照中的模型名精确匹配。 */
export const llmPricingSchema = z.record(z.string(), llmModelPricingSchema);

/** 从 llmPricingSchema 推导出的模型定价表类型。 */
export type LlmPricing = z.infer<typeof llmPricingSchema>;

/** 管理端 LLM 配置视图：生效值按目录激活 > 覆盖 > 环境变量投影，API Key 只回 hasKey 与 keyLast4。 */
export const llmConfigSchema = z.object({
  enabled: z.boolean(),
  baseUrl: z.string(),
  model: z.string(),
  hasKey: z.boolean(),
  /** 生效 provider id；legacy 形态为 legacy，未配置时为 null。 */
  providerId: z.string().nullable(),
  /** 生效协议 wire 值；未配置时为 null。 */
  protocol: llmProtocolSchema.nullable(),
  /** 凭证按协议口径是否齐备，anthropic-messages 轨密钥可空。 */
  credentialsComplete: z.boolean(),
  /** legacy 形态取值来源：custom 为存在 tutor 覆盖，env 为纯环境变量。 */
  source: z.enum(['custom', 'env']),
  /** tutor 密钥行尾 4 位辨识号；环境变量态与目录激活态为 null。 */
  keyLast4: z.string().nullable(),
  /** 月度预算（元）；null 表示未设预算。 */
  monthlyBudgetCny: z.number().nullable(),
  /** 模型定价表；null 表示未设定价。 */
  pricing: llmPricingSchema.nullable()
});

/** 从 llmConfigSchema 推导出的 LLM 配置视图类型。 */
export type LlmConfig = z.infer<typeof llmConfigSchema>;

/** 更新 LLM 配置的请求参数：baseUrl/model 与预算/定价为状态型字段，apiKey 只写。 */
export interface LlmConfigUpdateInput {
  /** API 密钥（只写）：非空白才发送，空或未提供表示不变更。 */
  apiKey?: string;
  /** 端点覆盖值：非空白落覆盖，空串或缺省清除覆盖并回退环境变量。 */
  baseUrl?: string;
  /** 清除 tutor 密钥行；仅真值才发送。 */
  clearKey?: boolean;
  /** 答疑开关；开启且无可用客户端时服务端拒绝并回滚本次全部变更。 */
  enabled: boolean;
  /** 模型名覆盖值：非空白落覆盖，空串或缺省清除覆盖并回退环境变量。 */
  model?: string;
  /** 月度预算（元）；缺省表示清除预算，调用方应总是携带当前值。 */
  monthlyBudgetCny?: number | null;
  /** 模型定价表；缺省表示清除定价，调用方应总是携带当前值。 */
  pricing?: LlmPricing | null;
}

/** 管理端本月用量视图：UTC 自然月口径的已用、预算、百分比、状态与分场景小计。 */
export const llmUsageSchema = z.object({
  monthUtc: z.string(),
  /** 月度预算（元）；null 表示未设预算。 */
  budgetCny: z.number().nullable(),
  /** 本月已用估算成本（元）。 */
  spentCny: z.number(),
  /** 已用百分比（可超 100）；未设预算时为 null。 */
  percent: z.number().int().nullable(),
  /** 状态：UNSET 未设预算，OK 正常，WARN 达到 80%，EXCEEDED 达到 100%。 */
  status: z.enum(['UNSET', 'OK', 'WARN', 'EXCEEDED']),
  /** 按场景汇总的 token、微元成本与调用次数。 */
  byScene: z.record(
    z.string(),
    z.object({
      tokens: z.number(),
      costMicroCny: z.number(),
      calls: z.number()
    })
  )
});

/** 从 llmUsageSchema 推导出的本月用量视图类型。 */
export type LlmUsage = z.infer<typeof llmUsageSchema>;

/** provider 目录条目：只回密钥可用性与尾号，明文 API Key 永不回读。 */
export const llmProviderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  protocol: llmProtocolSchema,
  baseUrl: z.string(),
  model: z.string(),
  /** 入库密钥或环境变量密钥任一可用。 */
  hasKey: z.boolean(),
  /** 入库密钥尾 4 位辨识号；环境变量态或未配置为 null。 */
  keyLast4: z.string().nullable(),
  /** 是否为当前激活 provider。 */
  active: z.boolean()
});

/** 从 llmProviderSchema 推导出的 provider 条目类型。 */
export type LlmProvider = z.infer<typeof llmProviderSchema>;

/** provider 目录列表信封：后端 data 以 items 数组承载目录。 */
export const llmProviderListSchema = z.object({
  items: z.array(llmProviderSchema)
});

/** 新增 provider 的请求参数：id 与元数据必填，apiKey 只写可选。 */
export interface LlmProviderCreateInput {
  /** API 密钥（只写）：非空白才发送，空或未提供表示不录密钥。 */
  apiKey?: string;
  baseUrl: string;
  id: string;
  model: string;
  name: string;
  protocol: LlmProtocol;
}

/** 更新 provider 的请求参数：id 走路径不可改，apiKey 只写可选。 */
export interface LlmProviderUpdateInput {
  /** API 密钥（只写）：非空白才发送，空或未提供表示不变更。 */
  apiKey?: string;
  baseUrl: string;
  model: string;
  name: string;
  protocol: LlmProtocol;
}

/** Prompt 场景名。 */
export const promptNameSchema = z.enum(['ask', 'review', 'appeal']);

/** 从 promptNameSchema 推导出的场景名类型。 */
export type PromptName = z.infer<typeof promptNameSchema>;

/** Prompt 版本标签：ACTIVE 为当前取用，CANDIDATE 为候选待启用。 */
export const promptLabelSchema = z.enum(['ACTIVE', 'CANDIDATE']);

/** 从 promptLabelSchema 推导出的版本标签类型。 */
export type PromptLabel = z.infer<typeof promptLabelSchema>;

/** Prompt 版本行：内容为 append-only 快照，label 表达启用态。 */
export const promptVersionSchema = z.object({
  id: idSchema,
  name: promptNameSchema,
  version: z.number().int().positive(),
  label: promptLabelSchema,
  content: z.string(),
  createdAt: isoDateTimeSchema
});

/** 从 promptVersionSchema 推导出的 Prompt 版本行类型。 */
export type PromptVersion = z.infer<typeof promptVersionSchema>;

/** Prompt 版本行分页响应。 */
export const promptVersionPageSchema = pageResponseSchema(promptVersionSchema);

/** 从 promptVersionPageSchema 推导出的分页响应类型。 */
export type PromptVersionPage = z.infer<typeof promptVersionPageSchema>;

/** Prompt 版本行检索参数：name 与 label 精确过滤，空值不出现在查询串里。 */
export interface PromptVersionQuery {
  label?: PromptLabel;
  name?: PromptName;
  page?: number;
  size?: number;
}

/** 登记 Prompt 新版本的请求参数：版本号由服务端分配。 */
export interface PromptRegisterInput {
  content: string;
  name: PromptName;
}
