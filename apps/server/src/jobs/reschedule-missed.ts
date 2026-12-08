import type {
  PublishRepository,
  PublishTarget,
} from '../modules/posts/publish.repository'
import type { RulesRepository } from '../modules/rules/rules.repository'
import { nextRuleSlot } from '../modules/scheduling/next-rule-slot'
import { ScheduleError } from '../modules/scheduling/plan-schedule'

/** Số lần dời tối đa trước khi chuyển `missed`. */
export const MAX_SHIFTS = 3

const SHIFT_NOTE = /shifted:(\d+)/

/** Số lần đã dời, đọc từ `note` dạng `shifted:<n>`. */
export function shiftCount(note: string | null): number {
  const m = note ? SHIFT_NOTE.exec(note) : null
  return m ? Number(m[1]) : 0
}

function withShiftCount(note: string | null, n: number): string {
  const tag = `shifted:${n}`
  if (!note) return tag
  return SHIFT_NOTE.test(note)
    ? note.replace(SHIFT_NOTE, tag)
    : `${note} ${tag}`
}

export type RescheduleMissedDeps = {
  targets: PublishRepository
  rules: Pick<RulesRepository, 'getEffectiveRule'>
  now: () => Date
  enqueue: (targetId: string, at: Date) => Promise<void>
}

/**
 * Dời target quá hạn sang khung trống kế tiếp của quy tắc hiệu lực, giữ nguyên
 * `original_scheduled_at` rồi enqueue lại. Trả null nếu trang không có quy tắc
 * hoặc không còn khung trống (người gọi chuyển `missed`).
 */
export async function rescheduleMissed(
  deps: RescheduleMissedDeps,
  target: PublishTarget,
): Promise<Date | null> {
  const rule = await deps.rules.getEffectiveRule(target.pageId)
  if (!rule) return null
  const others = await deps.targets.queuedScheduledTimes(
    target.pageId,
    target.id,
  )
  const busy = others.map((o) => o.scheduledAt)
  // Chỉ nối tiếp sau các bài dự định đăng trước nó (original_scheduled_at sớm hơn).
  const before = others.filter(
    (o) =>
      o.originalScheduledAt.getTime() < target.originalScheduledAt.getTime(),
  )
  const lastScheduled = before.length
    ? new Date(Math.max(...before.map((o) => o.scheduledAt.getTime())))
    : null
  let at: Date
  try {
    at = nextRuleSlot({
      rule,
      now: deps.now(),
      lastScheduled,
      busy,
      isFirst: false,
    })
  } catch (err) {
    if (err instanceof ScheduleError) return null
    throw err
  }
  const moved = await deps.targets.update(target.id, ['queued'], {
    scheduledAt: at,
    note: withShiftCount(target.note, shiftCount(target.note) + 1),
  })
  if (!moved) return null
  await deps.enqueue(target.id, at)
  return at
}
