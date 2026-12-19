import type {
  PageScheduleRow,
  PublishRepository,
  PublishTarget,
} from '../modules/posts/publish.repository'
import type { RulesRepository } from '../modules/rules/rules.repository'
import { nextRuleSlot } from '../modules/scheduling/next-rule-slot'
import { loadPacing, type PacingSource } from '../modules/scheduling/pacing'
import { ScheduleError } from '../modules/scheduling/plan-schedule'
import { shiftCount, withShiftCount } from '../modules/scheduling/shift-note'

/** Số lần dời tối đa trước khi chuyển `missed`. */
export const MAX_SHIFTS = 3

const SKEW_MS = 30_000

/**
 * Target đã trễ quá hạn: đến hạn và trễ hơn `graceMs`. Từ lần dời thứ hai, hạn trễ
 * tính từ scheduled_at mới để không dời mãi.
 */
export function isOverdue(
  t: Pick<PageScheduleRow, 'scheduledAt' | 'originalScheduledAt' | 'note'>,
  now: Date,
  graceMs: number,
): boolean {
  if (t.scheduledAt.getTime() > now.getTime() + SKEW_MS) return false
  const lateFrom =
    shiftCount(t.note) === 0 ? t.originalScheduledAt : t.scheduledAt
  return now.getTime() - lateFrom.getTime() > graceMs
}

export type RescheduleMissedDeps = {
  targets: PublishRepository
  rules: Pick<RulesRepository, 'getEffectiveRule'>
  now: () => Date
  enqueue: (targetId: string, at: Date) => Promise<void>
  log: (msg: string) => void
  /** Giãn cách toàn hệ thống và độ lệch giờ; thiếu thì tắt. */
  pacing?: PacingSource
  rng?: () => number
}

type Slot = { scheduledAt: Date; originalScheduledAt: Date }

/**
 * Dời MỌI target queued quá hạn của trang (cùng trang với `target`) trong một lượt,
 * theo thứ tự `original_scheduled_at` (rồi scheduled_at): bài dự định trước nhận khung
 * trước, giờ mới của bài trước làm mốc cho bài sau. Giữ nguyên `original_scheduled_at`,
 * ghi `shifted:<n>` rồi enqueue lại. Bài đã dời quá MAX_SHIFTS lần, trang không có quy
 * tắc hoặc không còn khung trống ⇒ `missed`.
 *
 * Không dựa vào thứ tự job: pg-boss lấy job theo lúc tạo, nên bài tạo sau mà giờ
 * gốc sớm hơn vẫn phải xếp trước.
 */
export async function rescheduleOverdueOfPage(
  deps: RescheduleMissedDeps,
  target: PublishTarget,
  graceMs: number,
): Promise<void> {
  const t0 = deps.now()
  const rows = await deps.targets.scheduleRowsOfPage(target.pageId)
  const others = rows.filter((r) => r.id !== target.id)
  const overdue: PageScheduleRow[] = [
    target,
    ...others.filter((r) => r.status === 'queued' && isOverdue(r, t0, graceMs)),
  ]
  const overdueIds = new Set(overdue.map((r) => r.id))
  // Khung đang chiếm: target queued chưa quá hạn và bài đã hẹn trên Facebook.
  // Giờ cũ của bài quá hạn không được tính (sắp bị dời).
  const occupied: Slot[] = others.filter((r) => !overdueIds.has(r.id))
  overdue.sort(
    (a, b) =>
      a.originalScheduledAt.getTime() - b.originalScheduledAt.getTime() ||
      a.scheduledAt.getTime() - b.scheduledAt.getTime(),
  )

  const rule = await deps.rules.getEffectiveRule(target.pageId)
  const missed = async (id: string) => {
    if (await deps.targets.update(id, ['queued'], { status: 'missed' }))
      deps.log(`target ${id} (trang ${target.pageId}) missed`)
  }

  const loaded = await loadPacing(deps.pacing, t0)
  // Giờ cũ của bài quá hạn (sắp dời) không được chiếm hạn mức hay giãn cách.
  const stale = new Set(overdue.map((r) => r.scheduledAt.getTime()))
  const pacing = {
    ...loaded,
    globalBusy: loaded.globalBusy.filter(
      (e) => e.pageId !== target.pageId || !stale.has(e.at.getTime()),
    ),
  }
  let lastPlaced: Date | null = null
  for (const o of overdue) {
    if (!rule || shiftCount(o.note) >= MAX_SHIFTS) {
      await missed(o.id)
      continue
    }
    // Chỉ nối tiếp sau các bài dự định đăng trước nó (original_scheduled_at sớm hơn)
    // và sau bài quá hạn vừa dời trong lượt này.
    const anchors = occupied
      .filter(
        (s) =>
          s.originalScheduledAt.getTime() < o.originalScheduledAt.getTime(),
      )
      .map((s) => s.scheduledAt.getTime())
    if (lastPlaced) anchors.push(lastPlaced.getTime())
    const lastScheduled = anchors.length ? new Date(Math.max(...anchors)) : null
    let at: Date
    try {
      at = nextRuleSlot({
        rule,
        now: t0,
        lastScheduled,
        busy: occupied.map((s) => s.scheduledAt),
        isFirst: false,
        pageId: target.pageId,
        pacing,
        rng: deps.rng,
      })
    } catch (err) {
      if (!(err instanceof ScheduleError)) throw err
      await missed(o.id)
      continue
    }
    const moved = await deps.targets.update(o.id, ['queued'], {
      scheduledAt: at,
      note: withShiftCount(o.note, shiftCount(o.note) + 1),
    })
    if (!moved) continue
    occupied.push({
      scheduledAt: at,
      originalScheduledAt: o.originalScheduledAt,
    })
    lastPlaced = at
    pacing.globalBusy.push({ pageId: target.pageId, at })
    await deps.enqueue(o.id, at)
    deps.log(`target ${o.id} (trang ${target.pageId}) quá hạn, dời khung`)
  }
}
