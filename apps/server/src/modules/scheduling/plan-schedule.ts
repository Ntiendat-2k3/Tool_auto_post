import { TZDate } from '@date-fns/tz'

export type ScheduleErrorCode = 'no_slots' | 'at_in_past' | 'at_required'

export class ScheduleError extends Error {
  constructor(
    public readonly code: ScheduleErrorCode,
    public readonly pageId?: string,
  ) {
    super(pageId ? `${code}: ${pageId}` : code)
    this.name = 'ScheduleError'
  }
}

export interface PlanScheduleInput {
  mode: 'now' | 'at' | 'slots'
  pageIds: string[]
  at?: Date
  now: Date
  spacing: { minMinutes: number; maxMinutes: number }
  slotsByPage: Record<string, { timeOfDay: string; weekdays: number[] }[]>
  busyByPage: Record<string, Date[]>
  rng: () => number
  timeZone?: string
}

export interface PlannedPost {
  pageId: string
  scheduledAt: Date
}

const DEFAULT_TZ = 'Asia/Ho_Chi_Minh'
const MINUTE_MS = 60_000
/** Khung phải nằm trong [now, now + 14 ngày] (tính cả mốc đúng 14 ngày). */
const HORIZON_MS = 14 * 24 * 60 * MINUTE_MS

const minuteKey = (d: Date) => Math.floor(d.getTime() / MINUTE_MS)

function planSequential(input: PlanScheduleInput, start: Date): PlannedPost[] {
  const { minMinutes, maxMinutes } = input.spacing
  let t = start.getTime()
  return input.pageIds.map((pageId, i) => {
    if (i > 0) {
      const gap = Math.round(
        minMinutes + input.rng() * (maxMinutes - minMinutes),
      )
      t += gap * MINUTE_MS
    }
    return { pageId, scheduledAt: new Date(t) }
  })
}

function earliestSlot(
  pageId: string,
  input: PlanScheduleInput,
  tz: string,
): Date {
  const slots = input.slotsByPage[pageId] ?? []
  const busy = new Set((input.busyByPage[pageId] ?? []).map(minuteKey))
  const nowMs = input.now.getTime()
  const localNow = new TZDate(input.now, tz)
  let best: Date | undefined

  for (let day = 0; day <= 15; day++) {
    for (const slot of slots) {
      const [h = 0, m = 0] = slot.timeOfDay.split(':').map(Number)
      const c = new TZDate(
        localNow.getFullYear(),
        localNow.getMonth(),
        localNow.getDate() + day,
        h,
        m,
        0,
        0,
        tz,
      )
      if (!slot.weekdays.includes(c.getDay())) continue
      const ms = c.getTime()
      if (ms <= nowMs || ms > nowMs + HORIZON_MS) continue
      if (busy.has(Math.floor(ms / MINUTE_MS))) continue
      if (!best || ms < best.getTime()) best = new Date(ms)
    }
  }
  if (!best) throw new ScheduleError('no_slots', pageId)
  return best
}

export function planSchedule(input: PlanScheduleInput): PlannedPost[] {
  if (input.pageIds.length === 0) return []
  const tz = input.timeZone ?? DEFAULT_TZ

  if (input.mode === 'now') return planSequential(input, input.now)

  if (input.mode === 'at') {
    if (!input.at) throw new ScheduleError('at_required')
    if (input.at.getTime() < input.now.getTime())
      throw new ScheduleError('at_in_past')
    return planSequential(input, input.at)
  }

  return input.pageIds.map((pageId) => ({
    pageId,
    scheduledAt: earliestSlot(pageId, input, tz),
  }))
}
