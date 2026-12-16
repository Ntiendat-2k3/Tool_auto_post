import { z } from 'zod'
import { scheduleRuleSchema } from '../rules/schedule-rule.schema'

export const PAGE_STATUSES = ['active', 'token_invalid', 'disabled'] as const
export type PageStatus = (typeof PAGE_STATUSES)[number]

export const PUBLISH_MODES = ['tool', 'facebook'] as const
export type PublishMode = (typeof PUBLISH_MODES)[number]

export const pageDto = z.object({
  id: z.string(),
  name: z.string(),
  about: z.string().nullable().optional(),
  pictureUrl: z.string().nullable(),
  status: z.enum(PAGE_STATUSES),
  publishMode: z.enum(PUBLISH_MODES),
  groupId: z.string().nullable(),
  /** Quy tắc hẹn lịch riêng của trang (null = lấy theo nhóm/mặc định). */
  rule: scheduleRuleSchema.nullable(),
})
export type PageDto = z.infer<typeof pageDto>

export const slotDto = z.object({
  id: z.string().optional(),
  timeOfDay: z.string().regex(/^\d{2}:\d{2}$/),
  weekdays: z.array(z.number().int().min(0).max(6)),
})
export type SlotDto = z.infer<typeof slotDto>
