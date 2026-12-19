import { TZDate } from '@date-fns/tz'
import { QUIET_HOURS, type ScheduleRule } from '@tap/shared'
import { nextNaturalSlot } from './natural-slot'
import { NO_PACING, type Pacing } from './pacing'
import { ScheduleError } from './plan-schedule'

export interface NextRuleSlotInput {
  rule: ScheduleRule
  now: Date
  lastScheduled: Date | null
  busy: Date[]
  isFirst: boolean
  timeZone?: string
  /** Trang đang lập lịch: gieo hạn mức ngày cho quy tắc "Tự nhiên". */
  pageId?: string
  pacing?: Pacing
  rng?: () => number
}

const DEFAULT_TZ = 'Asia/Ho_Chi_Minh'
const MINUTE_MS = 60_000
/** Tìm khung cố định trong tối đa 14 ngày kể từ mốc bắt đầu. */
const HORIZON_MS = 14 * 24 * 60 * MINUTE_MS

const minuteKey = (ms: number) => Math.floor(ms / MINUTE_MS)

const toMinutes = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Nếu mốc rơi vào [23:00, 06:00) giờ VN thì dời sang 06:00 kế tiếp. */
function applyQuietHours(ms: number, tz: string): number {
  const local = new TZDate(ms, tz)
  const minuteOfDay = local.getHours() * 60 + local.getMinutes()
  const start = toMinutes(QUIET_HOURS.start)
  const end = toMinutes(QUIET_HOURS.end)
  if (minuteOfDay >= start) {
    // Sau 23:00: dời sang 06:00 ngày hôm sau.
    return new TZDate(
      local.getFullYear(),
      local.getMonth(),
      local.getDate() + 1,
      Math.floor(end / 60),
      end % 60,
      0,
      0,
      tz,
    ).getTime()
  }
  if (minuteOfDay < end) {
    return new TZDate(
      local.getFullYear(),
      local.getMonth(),
      local.getDate(),
      Math.floor(end / 60),
      end % 60,
      0,
      0,
      tz,
    ).getTime()
  }
  return ms
}

/** Tính mốc đăng kế tiếp của một trang theo quy tắc hẹn lịch. */
export function nextRuleSlot(input: NextRuleSlotInput): Date {
  const { rule, now, lastScheduled, isFirst } = input
  const tz = input.timeZone ?? DEFAULT_TZ
  const nowMs = now.getTime()
  const shift = (ms: number) => (rule.quietHours ? applyQuietHours(ms, tz) : ms)

  if (isFirst && rule.firstPostImmediately) return new Date(shift(nowMs))

  if (rule.type === 'interval') {
    // Bài quá hạn đang dời lịch có thể không có mốc trước, nhưng đã chờ rồi.
    if (!isFirst && !lastScheduled) return new Date(shift(nowMs))
    const next =
      (lastScheduled?.getTime() ?? nowMs) + rule.intervalMinutes * MINUTE_MS
    return new Date(shift(Math.max(nowMs, next)))
  }

  if (rule.type === 'natural')
    return nextNaturalSlot({
      rule,
      pageId: input.pageId ?? '',
      now,
      busy: input.busy,
      pacing: input.pacing ?? NO_PACING,
      rng: input.rng ?? Math.random,
      timeZone: tz,
    })

  const busy = new Set(input.busy.map((d) => minuteKey(d.getTime())))
  const fromMs = Math.max(nowMs, lastScheduled?.getTime() ?? 0)
  const localFrom = new TZDate(fromMs, tz)
  let best: number | undefined

  for (let day = 0; day <= 15; day++) {
    for (const slot of rule.slots) {
      const [h = 0, m = 0] = slot.timeOfDay.split(':').map(Number)
      const c = new TZDate(
        localFrom.getFullYear(),
        localFrom.getMonth(),
        localFrom.getDate() + day,
        h,
        m,
        0,
        0,
        tz,
      )
      if (!slot.weekdays.includes(c.getDay())) continue
      const ms = c.getTime()
      if (ms <= fromMs || ms > fromMs + HORIZON_MS) continue
      const shifted = shift(ms)
      if (busy.has(minuteKey(shifted))) continue
      if (best === undefined || shifted < best) best = shifted
    }
  }
  if (best === undefined) throw new ScheduleError('no_slots')
  return new Date(best)
}
