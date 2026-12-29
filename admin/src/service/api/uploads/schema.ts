import { z } from 'zod';

import {
  idSchema,
  importFormatSchema,
  importRowStatusSchema,
  importStatusSchema,
  isoDateTimeSchema,
  pageResponseSchema
} from '@/service/api/common';

/** 导入格式类型。 */
export type ImportFormat = z.infer<typeof importFormatSchema>;

/** 导入批次状态类型。 */
export type ImportStatus = z.infer<typeof importStatusSchema>;

/** 导入行状态类型。 */
export type ImportRowStatus = z.infer<typeof importRowStatusSchema>;

/** 导入行级错误：code 为稳定英文枚举，message 为可展示原因。 */
export const importRowErrorSchema = z.object({
  code: z.string().min(1),
  field: z.string().nullable(),
  message: z.string().min(1)
});

/** 导入行级错误类型。 */
export type ImportRowError = z.infer<typeof importRowErrorSchema>;

/** 导入行视图；errors 为空数组表示该行通过校验。 */
export const importRowSchema = z.object({
  errors: z.array(importRowErrorSchema),
  externalKey: z.string().nullable(),
  rowNo: z.number().int().positive(),
  sentenceId: idSchema.nullable(),
  sentenceVersionId: idSchema.nullable(),
  status: importRowStatusSchema
});

/** 导入行视图类型。 */
export type ImportRow = z.infer<typeof importRowSchema>;

/** 批次级错误摘要；逐行原因在 rows[].errors 中。 */
export const importErrorSummarySchema = z.object({
  code: z.string(),
  message: z.string(),
  sampleRows: z.array(z.number().int()).optional(),
  schemaVersion: z.number().int()
});

/** 批次级错误摘要类型。 */
export type ImportErrorSummary = z.infer<typeof importErrorSummarySchema>;

/** 导入批次视图；文件导入与出题导入共用同一响应形状。 */
export const importBatchViewSchema = z.object({
  bankId: idSchema,
  batchId: z.string().min(1),
  committedAt: isoDateTimeSchema.nullable().optional(),
  createdAt: isoDateTimeSchema.optional(),
  errorSummary: importErrorSummarySchema.nullable().optional(),
  format: importFormatSchema.optional(),
  importedRows: z.number().int().nonnegative(),
  invalidRows: z.number().int().nonnegative(),
  originalFilename: z.string().optional(),
  previewedAt: isoDateTimeSchema.nullable().optional(),
  status: importStatusSchema,
  totalRows: z.number().int().nonnegative(),
  validRows: z.number().int().nonnegative()
});

/** 导入批次视图类型。 */
export type ImportBatchView = z.infer<typeof importBatchViewSchema>;

/** 导入预览响应；rows 至多返回前 100 条错误行明细。 */
export const importPreviewSchema = z.object({
  bankId: idSchema,
  batchId: z.string().min(1),
  errorSummary: importErrorSummarySchema.nullable(),
  format: importFormatSchema,
  invalidRows: z.number().int().nonnegative(),
  rows: z.array(importRowSchema),
  status: z.literal('PREVIEWED'),
  totalRows: z.number().int().nonnegative(),
  validRows: z.number().int().nonnegative()
});

/** 导入预览响应类型。 */
export type ImportPreview = z.infer<typeof importPreviewSchema>;

/** 导入批次分页响应 schema。 */
export const importBatchPageSchema = pageResponseSchema(importBatchViewSchema);

/** 导入批次详情：批次视图与行分页；详情批次字段恒完整。 */
export const importBatchDetailSchema = z.object({
  batch: importBatchViewSchema.extend({
    committedAt: isoDateTimeSchema.nullable(),
    createdAt: isoDateTimeSchema,
    errorSummary: importErrorSummarySchema.nullable(),
    format: importFormatSchema,
    originalFilename: z.string(),
    previewedAt: isoDateTimeSchema.nullable()
  }),
  rows: pageResponseSchema(importRowSchema)
});

/** 导入批次详情类型。 */
export type ImportBatchDetail = z.infer<typeof importBatchDetailSchema>;

/** 导入批次列表查询条件；from / to 为 YYYY-MM-DD，to 含当日。 */
export const importBatchListQuerySchema = z.object({
  bankId: idSchema.optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.number().int().positive().optional(),
  size: z.number().int().positive().max(100).optional(),
  status: importStatusSchema.optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
});

/** 导入批次列表查询类型。 */
export type ImportBatchListQuery = z.infer<typeof importBatchListQuerySchema>;

/** 导入批次详情查询条件。 */
export const importBatchDetailQuerySchema = z.object({
  page: z.number().int().positive().optional(),
  size: z.number().int().positive().max(100).optional(),
  status: importRowStatusSchema.optional()
});

/** 导入批次详情查询类型。 */
export type ImportBatchDetailQuery = z.infer<typeof importBatchDetailQuerySchema>;

/** 回滚导入批次请求体；原因必填并随审计落库。 */
export const rollbackImportRequestSchema = z.object({
  reason: z.string().trim().min(1, '请填写回滚原因').max(500, '原因最多 500 个字符')
});

/** 回滚导入批次请求类型。 */
export type RollbackImportRequest = z.infer<typeof rollbackImportRequestSchema>;
