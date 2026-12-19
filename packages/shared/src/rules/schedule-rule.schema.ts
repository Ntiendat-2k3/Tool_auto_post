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

const toMin = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Lịch "Tự nhiên": mỗi ngày số bài và giờ đăng ngẫu nhiên trong các khung. */
export const naturalRuleSchema = z
  .object({
    type: z.literal('natural'),
    postsPerDay: z.object({
      min: z.number().int().min(1).max(10),
      max: z.number().int().min(1).max(10),
    }),
    windows: z.array(z.object({ start: timeOfDay, end: timeOfDay })).min(1),
    minGapMinutes: z.number().int().min(30).max(720),
    ...common,
  })
  .superRefine((r, ctx) => {
    if (r.postsPerDay.max < r.postsPerDay.min)
      ctx.addIssue({
        code: 'custom',
        path: ['postsPerDay', 'max'],
        message: 'Số bài tối đa phải >= tối thiểu',
      })
    const sorted = [...r.windows].sort(
      (a, b) => toMin(a.start) - toMin(b.start),
    )
    let prevEnd = -1
    for (const w of sorted) {
      if (toMin(w.start) >= toMin(w.end) || toMin(w.start) < prevEnd) {
        ctx.addIssue({
          code: 'custom',
          path: ['windows'],
          message:
            'Khung giờ phải có giờ bắt đầu trước giờ kết thúc và không chồng nhau',
        })
        return
      }
      prevEnd = toMin(w.end)
    }
  })

export const scheduleRuleSchema = z.discriminatedUnion('type', [
  intervalRuleSchema,
  fixedSlotsRuleSchema,
  naturalRuleSchema,
])
export type ScheduleRule = z.infer<typeof scheduleRuleSchema>
export type NaturalRule = Extract<ScheduleRule, { type: 'natural' }>

/** Giá trị gợi ý khi tạo quy tắc "Tự nhiên". */
export const NATURAL_DEFAULTS: NaturalRule = {
  type: 'natural',
  postsPerDay: { min: 2, max: 3 },
  windows: [
    { start: '07:00', end: '09:00' },
    { start: '11:00', end: '13:00' },
    { start: '19:00', end: '22:00' },
  ],
  minGapMinutes: 120,
  firstPostImmediately: false,
  quietHours: true,
}
