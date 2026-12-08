import { describeError } from '../lib/describe-error'
import { FB_SCHEDULE_MIN_LEAD_MS } from '../modules/facebook/publishers'
import type { PublishRepository } from '../modules/posts/publish.repository'

/** Cron 03:00 giờ Việt Nam hằng ngày. */
export const PUSH_FB_SCHEDULE_CRON = '0 3 * * *'
const MAX_LEAD_MS = 30 * 24 * 60 * 60_000

/**
 * Gửi `publish-target` ngay cho các target queued của trang chế độ `facebook` có giờ
 * đăng trong (now + 10', now + 30 ngày]: handler sẽ đẩy lịch lên Facebook.
 */
export async function pushFbSchedule(deps: {
  targets: Pick<PublishRepository, 'queuedForFbPush'>
  enqueue: (targetId: string, at: Date) => Promise<void>
  now: () => Date
  log: (msg: string) => void
}): Promise<number> {
  const t = deps.now()
  const due = await deps.targets.queuedForFbPush(
    new Date(t.getTime() + FB_SCHEDULE_MIN_LEAD_MS),
    new Date(t.getTime() + MAX_LEAD_MS),
  )
  let sent = 0
  for (const d of due) {
    try {
      await deps.enqueue(d.id, t)
      sent++
    } catch (err) {
      deps.log(`push-fb-schedule: enqueue ${d.id} lỗi: ${describeError(err)}`)
    }
  }
  if (sent > 0) deps.log(`push-fb-schedule: gửi ${sent} target để đẩy lịch`)
  return sent
}
