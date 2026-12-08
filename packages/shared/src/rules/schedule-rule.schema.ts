import { z } from 'zod'

/** Các nút chọn nhanh khoảng nghỉ (phút). */
export const INTERVAL_PRESETS = [20, 30, 60, 120, 240, 360, 720, 1440] as const

/** Khung giờ "Không đăng ban đêm": giờ rơi vào đây thì dời sang `end`. */
export const QUIET_HOURS = { start: '23:00', end: '06:00' } as const

const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

const common = {
  firstPostImmediately: z.boolean(),
  quietHours: z.boolean(),
}

export const intervalRuleSchema = z.object({
  type: z.literal('interval'),
  intervalMinutes: z.number().int().min(5).max(10080),
  ...common,
})

export const fixedSlotsRuleSchema = z.object({
  type: z.literal('fixed_slots'),
  slots: z
    .array(
      z.object({
        timeOfDay,
        weekdays: z.array(z.number().int().min(0).max(6)),
      }),
    )
    .min(1),
  ...common,
})

export const scheduleRuleSchema = z.discriminatedUnion('type', [
  intervalRuleSchema,
  fixedSlotsRuleSchema,
])
export type ScheduleRule = z.infer<typeof scheduleRuleSchema>
