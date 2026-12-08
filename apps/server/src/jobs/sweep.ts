import { describeError } from '../lib/describe-error'
import type { PublishRepository } from '../modules/posts/publish.repository'
import { recoverStuckTargets, UNKNOWN_OUTCOME_MESSAGE } from './recover-stuck'

export const SWEEP_INTERVAL_MS = 5 * 60_000
const AHEAD_MS = 60_000
/** Bài hẹn trên Facebook quá giờ đăng hơn 1 giờ mà chưa xác nhận đã lên. */
export const FB_CONFIRM_STALE_MS = 60 * 60_000

type SweepDeps = {
  targets: Pick<PublishRepository, 'failStuck' | 'dueQueued'>
  enqueue: (targetId: string, at: Date) => Promise<void>
  now: () => Date
  inFlight?: () => readonly string[]
  /** Báo Telegram cho target vừa bị chuyển failed; lỗi được bỏ qua. */
  notifyFailed?: (t: {
    id: string
    pageId: string
    message: string
  }) => Promise<void>
  log: (msg: string) => void
  /**
   * Gửi lại job xác nhận cho target `scheduled_on_fb` bị kẹt (hết lượt kiểm tra hoặc
   * gửi job lỗi). Mỗi target tối đa một lần mỗi giờ (ghi nhớ trong `sent`).
   */
  fbConfirm?: {
    targets: Pick<PublishRepository, 'staleScheduledOnFb'>
    confirm: (targetId: string, at: Date) => Promise<void>
    sent: Map<string, number>
  }
}

/**
 * Khôi phục target kẹt, rồi enqueue lại mọi target queued sắp đến hạn.
 * Job trùng vô hại: handler tự chặn ở bước 1 và bước 5.
 */
export async function sweep(deps: SweepDeps): Promise<void> {
  const { targets, enqueue, now, log, inFlight } = deps
  const recovered = await recoverStuckTargets({ targets, now, inFlight })
  if (recovered.length > 0)
    log(`sweep: ${recovered.length} target kẹt đã chuyển failed`)
  for (const r of recovered) {
    try {
      await deps.notifyFailed?.({
        id: r.id,
        pageId: r.pageId,
        message: UNKNOWN_OUTCOME_MESSAGE,
      })
    } catch (err) {
      log(`sweep: báo Telegram lỗi: ${describeError(err)}`)
    }
  }
  const t = now()
  const due = await targets.dueQueued(new Date(t.getTime() + AHEAD_MS))
  for (const d of due) {
    const at = d.scheduledAt.getTime() > t.getTime() ? d.scheduledAt : t
    try {
      await enqueue(d.id, at)
    } catch (err) {
      log(`sweep: enqueue ${d.id} lỗi: ${describeError(err)}`)
    }
  }
  if (due.length > 0) log(`sweep: enqueue lại ${due.length} target`)
  if (deps.fbConfirm) await resendFbConfirm(deps.fbConfirm, t, log)
}

async function resendFbConfirm(
  fb: NonNullable<SweepDeps['fbConfirm']>,
  t: Date,
  log: (msg: string) => void,
): Promise<void> {
  const stale = await fb.targets.staleScheduledOnFb(
    new Date(t.getTime() - FB_CONFIRM_STALE_MS),
  )
  const ids = new Set(stale.map((s) => s.id))
  for (const id of fb.sent.keys()) if (!ids.has(id)) fb.sent.delete(id)
  let sent = 0
  for (const { id } of stale) {
    const last = fb.sent.get(id)
    if (last !== undefined && t.getTime() - last < FB_CONFIRM_STALE_MS) continue
    try {
      await fb.confirm(id, t)
      fb.sent.set(id, t.getTime())
      sent++
    } catch (err) {
      log(`sweep: gửi lại job xác nhận ${id} lỗi: ${describeError(err)}`)
    }
  }
  if (sent > 0) log(`sweep: gửi lại ${sent} job xác nhận bài hẹn Facebook`)
}
