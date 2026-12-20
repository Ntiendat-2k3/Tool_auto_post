import type { ScheduleRule } from '@tap/shared'
import { nextRuleSlot } from './next-rule-slot'
import { NO_PACING, type Pacing } from './pacing'

export type ScheduleErrorCode =
  | 'no_slots'
  | 'at_in_past'
  | 'at_required'
  | 'no_rule'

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
  /** 'slots' là bí danh cũ của 'rule': khung cố định lấy từ slotsByPage. */
  mode: 'now' | 'at' | 'rule' | 'slots'
  pageIds: string[]
  at?: Date
  now: Date
  slotsByPage: Record<string, { timeOfDay: string; weekdays: number[] }[]>
  rulesByPage?: Record<string, ScheduleRule>
  lastByPage?: Record<string, Date | null>
  busyByPage: Record<string, Date[]>
  rng: () => number
  timeZone?: string
  /** Giãn cách toàn hệ thống và độ lệch; thiếu thì tắt. */
  pacing?: Pacing
}

export interface PlannedPost {
  pageId: string
  scheduledAt: Date
}

const DEFAULT_TZ = 'Asia/Ho_Chi_Minh'

/** Đăng ngay / giờ cụ thể: mỗi bài một trang nên đăng đúng mốc đó. */
function planAt(input: PlanScheduleInput, start: Date): PlannedPost[] {
  return input.pageIds.map((pageId) => ({
    pageId,
    scheduledAt: new Date(start),
  }))
}

/** Mỗi trang gọi nextRuleSlot; bài trước của cùng trang làm mốc cho bài sau. */
function planByRule(input: PlanScheduleInput, tz: string): PlannedPost[] {
  const last: Record<string, Date | null> = { ...input.lastByPage }
  const busy: Record<string, Date[]> = {}
  const base = input.pacing ?? NO_PACING
  // Bài vừa xếp cho trang trước cũng chiếm chỗ với các trang sau.
  const pacing: Pacing = { ...base, globalBusy: [...base.globalBusy] }
  return input.pageIds.map((pageId) => {
    const rule: ScheduleRule | undefined =
      input.mode === 'slots'
        ? {
            type: 'fixed_slots',
            slots: input.slotsByPage[pageId] ?? [],
            firstPostImmediately: false,
            quietHours: false,
          }
        : input.rulesByPage?.[pageId]
    if (!rule) throw new ScheduleError('no_rule', pageId)
    const pageBusy = busy[pageId] ?? [...(input.busyByPage[pageId] ?? [])]
    busy[pageId] = pageBusy
    let scheduledAt: Date
    try {
      scheduledAt = nextRuleSlot({
        rule,
        now: input.now,
        lastScheduled: last[pageId] ?? null,
        busy: pageBusy,
        isFirst: (last[pageId] ?? null) === null,
        timeZone: tz,
        pageId,
        pacing,
        rng: input.rng,
      })
    } catch (e) {
      if (e instanceof ScheduleError && e.code === 'no_slots')
        throw new ScheduleError('no_slots', pageId)
      throw e
    }
    last[pageId] = scheduledAt
    pageBusy.push(scheduledAt)
    pacing.globalBusy.push({ pageId, at: scheduledAt })
    return { pageId, scheduledAt }
  })
}

export function planSchedule(input: PlanScheduleInput): PlannedPost[] {
  if (input.pageIds.length === 0) return []
  const tz = input.timeZone ?? DEFAULT_TZ

  if (input.mode === 'now') return planAt(input, input.now)

  if (input.mode === 'at') {
    if (!input.at) throw new ScheduleError('at_required')
    if (input.at.getTime() < input.now.getTime())
      throw new ScheduleError('at_in_past')
    return planAt(input, input.at)
  }

  return planByRule(input, tz)
}
