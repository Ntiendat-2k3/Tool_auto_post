import { z } from 'zod'

export const POOL_KINDS = ['caption', 'comment', 'link'] as const
export type PoolKind = (typeof POOL_KINDS)[number]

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
})
export type PoolItemDto = z.infer<typeof poolItemDto>

/** Một dòng gán kho: chủ sở hữu (trang/nhóm) dùng kho nào cho loại nào. */
export const poolAssignmentDto = z.object({
  ownerType: z.enum(['page', 'group']),
  ownerId: z.string(),
  kind: z.enum(POOL_KINDS),
  poolId: z.string().nullable(),
  mode: contentModeSchema.nullable().optional(),
  linkPoolId: z.string().nullable().optional(),
})
export type PoolAssignmentDto = z.infer<typeof poolAssignmentDto>

export const linkFormatRuleSchema = z.object({
  domain: z.string().min(1),
  prefix: z.string(),
  includeSubdomains: z.boolean(),
})
export type LinkFormatRule = z.infer<typeof linkFormatRuleSchema>
