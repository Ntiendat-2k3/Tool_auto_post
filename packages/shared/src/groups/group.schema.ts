import { z } from 'zod'

export const groupDto = z.object({
  id: z.string(),
  name: z.string(),
  pageIds: z.array(z.string()),
})
export type GroupDto = z.infer<typeof groupDto>
