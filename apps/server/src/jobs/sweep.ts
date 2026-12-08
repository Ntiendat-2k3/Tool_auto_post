import { describeError } from '../lib/describe-error'
import type { PublishRepository } from '../modules/posts/publish.repository'
import { recoverStuckTargets, UNKNOWN_OUTCOME_MESSAGE } from './recover-stuck'

export const SWEEP_INTERVAL_MS = 5 * 60_000
const AHEAD_MS = 60_000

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
}
