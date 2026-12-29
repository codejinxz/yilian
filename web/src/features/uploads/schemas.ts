import { z } from "zod";
import {
  contentStatusSchema,
  idSchema,
  isoDateTimeSchema,
  pageResponseSchema,
  reviewStateSchema,
  visibilitySchema,
} from "@/lib/schemas/common";

export const chunkSchema = z.object({
  index: z.number().int().nonnegative(),
  zh: z.string().min(1),
  answers: z.array(z.string().min(1)).min(1),
  tag: z.string().nullable(),
  note: z.string().nullable(),
});

export type Chunk = z.infer<typeof chunkSchema>;

export const sentenceViewSchema = z.object({
  id: z.string().min(1),
  version: z.number().int().nonnegative(),
  sentenceVersionId: idSchema,
  questionVersion: z.number().int().positive(),
  status: contentStatusSchema,
  deleted: z.boolean(),
  zh: z.string().optional(),
  ref: z.string().optional(),
  note: z.string().nullable().optional(),
  chunks: z.array(chunkSchema).optional(),
  blank: z.array(z.number().int().nonnegative()).optional(),
  tags: z.array(z.string()).optional(),
  level: z.string().nullable().optional(),
  // 音标（可选）：本地引擎经此 schema 缓存句子，缺它会把远端 ipa 静默剥离，
  // 练习页「音标」切换就只剩 mock 路径可达。
  ipa: z.string().optional(),
});

export type SentenceView = z.infer<typeof sentenceViewSchema>;

export const bankViewSchema = z.object({
  id: idSchema,
  ownerId: idSchema.nullable(),
  name: z.string().min(1),
  description: z.string().nullable(),
  visibility: visibilitySchema,
  status: contentStatusSchema,
  version: z.number().int().nonnegative(),
  sentenceCount: z.number().int().nonnegative(),
});

export type BankView = z.infer<typeof bankViewSchema>;

export const bankPageSchema = pageResponseSchema(bankViewSchema);

export const versionedSentencesSchema = z.object({
  version: z.number().int().nonnegative(),
  items: z.array(sentenceViewSchema),
  nextSinceVersion: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});

/**
 * 练习选题句列表行（API §5.3.1）：展示与跳转的最小字段，
 * 完整内容由点选后的 next?sentenceId= 返回；reviewState/reviewDueAt 为 null 表示未学（匿名恒为未学）。
 */
export const pickerSentenceSchema = z.object({
  id: z.string().min(1),
  zh: z.string().min(1),
  level: z.string().nullable(),
  status: contentStatusSchema,
  reviewState: reviewStateSchema.nullable(),
  reviewDueAt: isoDateTimeSchema.nullable(),
});

export type PickerSentence = z.infer<typeof pickerSentenceSchema>;

export const pickerSentencePageSchema = pageResponseSchema(pickerSentenceSchema);
