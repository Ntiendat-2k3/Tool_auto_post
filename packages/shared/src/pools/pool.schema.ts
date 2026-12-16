import { z } from 'zod'

export const BIO_MAX_LENGTH = 255

export const POOL_KINDS = [
  'caption',
  'comment',
  'link',
  'comment_image',
  'bio',
] as const
export type PoolKind = (typeof POOL_KINDS)[number]

export const ASSIGNABLE_POOL_KINDS = ['caption', 'comment', 'link'] as const
export type AssignablePoolKind = (typeof ASSIGNABLE_POOL_KINDS)[number]

export const POOL_STRATEGIES = ['random', 'sequential'] as const
export type PoolStrategy = (typeof POOL_STRATEGIES)[number]
export const poolStrategySchema = z.enum(POOL_STRATEGIES)

export const CONTENT_MODES = [
  'filename',
  'random',
  'sequential',
  'filename_link',
  'filename_link_inline',
] as const
export type ContentMode = (typeof CONTENT_MODES)[number]
export const contentModeSchema = z.enum(CONTENT_MODES)

export const COMMENT_MODES = [
  'filename',
  'random',
  'sequential',
  'none',
] as const
export type CommentMode = (typeof COMMENT_MODES)[number]
export const commentModeSchema = z.enum(COMMENT_MODES)

export const COMMENT_IMAGE_MODES = [
  'stt',
  'folder_named',
  'folder_silent',
] as const
export type CommentImageMode = (typeof COMMENT_IMAGE_MODES)[number]
export const commentImageModeSchema = z.enum(COMMENT_IMAGE_MODES)

export const ASSIGNMENT_MODES = [
  'filename',
  'random',
  'sequential',
  'filename_link',
  'filename_link_inline',
  'none',
] as const
export type AssignmentMode = (typeof ASSIGNMENT_MODES)[number]
export const assignmentModeSchema = z.enum(ASSIGNMENT_MODES)

export const poolDto = z.object({
  id: z.string(),
  kind: z.enum(POOL_KINDS),
  name: z.string(),
  strategy: poolStrategySchema.optional(),
  linkedLinkPoolId: z.string().nullable().optional(),
  itemCount: z.number().int(),
})
export type PoolDto = z.infer<typeof poolDto>

export const poolItemDto = z.object({
  id: z.string(),
  text: z.string(),
  seq: z.number().int().nullable().optional(),
  mediaId: z.string().uuid().nullable().optional(),
  mediaUrl: z.string().nullable().optional(),
})
export type PoolItemDto = z.infer<typeof poolItemDto>

/** Một dòng gán kho: chủ sở hữu (trang/nhóm) dùng kho nào cho loại nào. */
export const poolAssignmentDto = z.object({
  ownerType: z.enum(['page', 'group']),
  ownerId: z.string(),
  kind: z.enum(POOL_KINDS),
  poolId: z.string().nullable(),
  mode: assignmentModeSchema.nullable().optional(),
  linkPoolId: z.string().nullable().optional(),
  commentCount: z.number().int().min(1).max(20).nullable().optional(),
  imageMode: commentImageModeSchema.nullable().optional(),
  imagePoolId: z.string().nullable().optional(),
  imageCount: z.number().int().min(1).max(20).nullable().optional(),
})
export type PoolAssignmentDto = z.infer<typeof poolAssignmentDto>

const assignmentFields = {
  kind: z.enum(POOL_KINDS),
  poolId: z.string().min(1).nullable(),
  mode: assignmentModeSchema.nullable().optional(),
  linkPoolId: z.string().min(1).nullable().optional(),
  commentCount: z.number().int().min(1).max(20).nullable().optional(),
  imageMode: commentImageModeSchema.nullable().optional(),
  imagePoolId: z.string().min(1).nullable().optional(),
  imageCount: z.number().int().min(1).max(20).nullable().optional(),
}

export const assignBody = z.object({
  ownerType: z.enum(['page', 'group']),
  ownerId: z.string().min(1),
  ...assignmentFields,
})
export type AssignBody = z.infer<typeof assignBody>

export const assignBulkBody = z.object({
  ownerType: z.enum(['page', 'group']),
  ownerIds: z.array(z.string().min(1)).min(1),
  ...assignmentFields,
})
export type AssignBulkBody = z.infer<typeof assignBulkBody>

const poolSummaryEntry = z
  .object({ poolName: z.string(), itemCount: z.number().int() })
  .nullable()

export const poolSummarySchema = z.object({
  caption: poolSummaryEntry,
  comment: poolSummaryEntry,
  link: poolSummaryEntry,
  contentMode: contentModeSchema.nullable().optional(),
  linkedLinkPoolName: z.string().nullable().optional(),
  commentMode: commentModeSchema.nullable().optional(),
  commentCount: z.number().int().min(1).max(20).nullable().optional(),
  imageMode: commentImageModeSchema.nullable().optional(),
  imagePoolName: z.string().nullable().optional(),
  imageCount: z.number().int().min(1).max(20).nullable().optional(),
})
/** Kho sẽ bốc cho một trang theo từng loại (trang → nhóm); null = không có kho. */
export type PoolSummary = z.infer<typeof poolSummarySchema>

export const addImagePoolItemsBody = z.object({
  items: z
    .array(
      z.object({
        mediaId: z.string().uuid(),
        filename: z.string().min(1),
        seq: z.number().int().min(1).nullable().optional(),
      }),
    )
    .min(1),
})
export type AddImagePoolItemsBody = z.infer<typeof addImagePoolItemsBody>

const poolImportMode = z.enum(['append', 'replace'])

export const importPoolItemsBody = z.union([
  z.object({
    rawText: z.string(),
    format: z.enum(['txt', 'csv']),
    mode: poolImportMode,
  }),
  z.object({
    items: z.array(
      z.object({ seq: z.number().int().min(1), text: z.string() }),
    ),
    mode: poolImportMode,
  }),
])
export type ImportPoolItemsBody = z.infer<typeof importPoolItemsBody>

export const linkFormatRuleSchema = z.object({
  domain: z.string().min(1),
  prefix: z.string(),
  includeSubdomains: z.boolean(),
})
export type LinkFormatRule = z.infer<typeof linkFormatRuleSchema>
