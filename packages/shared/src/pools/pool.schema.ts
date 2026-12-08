import { z } from 'zod'

export const POOL_KINDS = ['caption', 'comment', 'link'] as const
export type PoolKind = (typeof POOL_KINDS)[number]

export const poolDto = z.object({
  id: z.string(),
  kind: z.enum(POOL_KINDS),
  name: z.string(),
  itemCount: z.number().int(),
})
export type PoolDto = z.infer<typeof poolDto>

export const poolItemDto = z.object({
  id: z.string(),
  text: z.string(),
})
export type PoolItemDto = z.infer<typeof poolItemDto>

/** Một dòng gán kho: chủ sở hữu (trang/nhóm) dùng kho nào cho loại nào. */
export const poolAssignmentDto = z.object({
  ownerType: z.enum(['page', 'group']),
  ownerId: z.string(),
  kind: z.enum(POOL_KINDS),
  poolId: z.string(),
})
export type PoolAssignmentDto = z.infer<typeof poolAssignmentDto>
