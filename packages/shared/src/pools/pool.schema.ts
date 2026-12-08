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
