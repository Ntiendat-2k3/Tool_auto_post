import { z } from 'zod'
import { BIO_MAX_LENGTH } from '../pools/pool.schema'

export const BIO_APPLY_MODES = ['single', 'pool'] as const
export const BIO_BATCH_SCOPES = ['page', 'pages', 'group'] as const
export const BIO_BATCH_STATUSES = [
  'queued',
  'running',
  'completed',
  'undone',
] as const
export const BIO_ITEM_STATUSES = [
  'pending',
  'succeeded',
  'failed',
  'undone',
  'undo_failed',
] as const

const applyFields = {
  mode: z.enum(BIO_APPLY_MODES),
  about: z.string().min(1).max(BIO_MAX_LENGTH).optional(),
  poolId: z.string().uuid().optional(),
}

function requireModeInput(
  input: {
    mode: (typeof BIO_APPLY_MODES)[number]
    about?: string
    poolId?: string
  },
  ctx: z.RefinementCtx,
) {
  if (input.mode === 'single' && input.about === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['about'],
      message: 'about is required in single mode',
    })
  }
  if (input.mode === 'pool' && input.poolId === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['poolId'],
      message: 'poolId is required in pool mode',
    })
  }
}

export const applySinglePageBioBody = z
  .object(applyFields)
  .superRefine(requireModeInput)
export type ApplySinglePageBioBody = z.infer<typeof applySinglePageBioBody>

export const applyBulkBioBody = z
  .object({
    ...applyFields,
    scope: z.enum(['pages', 'group']),
    pageIds: z.array(z.string().min(1)).optional(),
    groupId: z.string().uuid().optional(),
  })
  .superRefine((input, ctx) => {
    requireModeInput(input, ctx)
    if (input.scope === 'pages' && !input.pageIds?.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['pageIds'],
        message: 'pageIds are required for pages scope',
      })
    }
    if (input.scope === 'group' && input.groupId === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['groupId'],
        message: 'groupId is required for group scope',
      })
    }
  })
export type ApplyBulkBioBody = z.infer<typeof applyBulkBioBody>

export const undoBioBatchBody = z.object({ batchId: z.string().uuid() })
export type UndoBioBatchBody = z.infer<typeof undoBioBatchBody>

export const bioBatchItemDto = z.object({
  id: z.string(),
  batchId: z.string(),
  pageId: z.string(),
  pageName: z.string(),
  previousAbout: z.string().nullable(),
  nextAbout: z.string(),
  status: z.enum(BIO_ITEM_STATUSES),
  errorMessage: z.string().nullable(),
  updatedAt: z.string(),
})
export type BioBatchItemDto = z.infer<typeof bioBatchItemDto>

export const bioBatchDto = z.object({
  id: z.string(),
  scope: z.enum(BIO_BATCH_SCOPES),
  groupId: z.string().nullable(),
  mode: z.enum(BIO_APPLY_MODES),
  poolId: z.string().nullable(),
  status: z.enum(BIO_BATCH_STATUSES),
  totalCount: z.number().int().nonnegative(),
  doneCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  undoneCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  items: z.array(bioBatchItemDto).optional(),
})
export type BioBatchDto = z.infer<typeof bioBatchDto>
