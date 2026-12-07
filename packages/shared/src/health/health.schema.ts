import { z } from 'zod'

export const healthResponseSchema = z.object({
  api: z.literal('ok'),
  db: z.enum(['ok', 'error']),
  checkedAt: z.iso.datetime(),
})

export type HealthResponse = z.infer<typeof healthResponseSchema>
