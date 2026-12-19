import type { PgBoss } from 'pg-boss'

export const PUBLISH_TARGET = 'publish-target'
/** Cron hằng ngày: đẩy lịch lên Facebook cho target vừa lọt vào khoảng 30 ngày. */
export const PUSH_FB_SCHEDULE = 'push-fb-schedule'
/** Đăng comment đầu bài sau giờ Facebook tự đăng. */
export const POST_DUE_COMMENT = 'post-due-comment'
/** Rải bù bình luận cho bài đã đăng. */
export const BACKFILL_COMMENT = 'backfill-comment'
/** Kiểm tra bài hẹn trên Facebook đã lên chưa. */
export const CONFIRM_FB_PUBLISHED = 'confirm-fb-published'

/** Tự kiểm tra cảnh báo (cron mỗi 10 phút). */
export const ALERTS_CHECK = 'alerts-check'

/** Tóm tắt hằng ngày gửi Telegram (cron 21:00). */
export const DAILY_SUMMARY = 'daily-summary'

/** Dọn file media của bài đã đăng (cron 04:30). */
export const MEDIA_CLEANUP = 'media-cleanup'

/** Kéo số liệu Facebook (lượt xem, follower, bài) cho trang Tổng quan. */
export const INSIGHTS_SYNC = 'insights-sync'

/** Mỗi giờ: ghi mốc lượt xem cho bài mới đăng (≤ 48 giờ). */
export const INSIGHTS_RECENT = 'insights-recent'

/** Cao hơn nhiều so với thời gian upload video/reel dài nhất (mặc định pg-boss chỉ 15 phút). */
export const PUBLISH_EXPIRE_SECONDS = 2 * 60 * 60

export const BIO_BATCH = 'bio-batch'
const QUEUES = [
  BIO_BATCH,
  PUBLISH_TARGET,
  PUSH_FB_SCHEDULE,
  POST_DUE_COMMENT,
  BACKFILL_COMMENT,
  CONFIRM_FB_PUBLISHED,
  ALERTS_CHECK,
  DAILY_SUMMARY,
  MEDIA_CLEANUP,
  INSIGHTS_SYNC,
  INSIGHTS_RECENT,
] as const

export async function ensureQueues(boss: PgBoss): Promise<void> {
  const opts = { expireInSeconds: PUBLISH_EXPIRE_SECONDS }
  for (const name of QUEUES) {
    if (!(await boss.getQueue(name))) {
      await boss.createQueue(name, opts)
    } else {
      await boss.updateQueue(name, opts)
    }
  }
}

export async function enqueueTarget(
  boss: PgBoss,
  targetId: string,
  at: Date,
): Promise<void> {
  await boss.send(
    PUBLISH_TARGET,
    { targetId },
    {
      startAfter: at,
      retryLimit: 0,
      expireInSeconds: PUBLISH_EXPIRE_SECONDS,
    },
  )
}

export type DueCommentJob = { targetId: string }
export type BackfillCommentJob = { targetId: string }
export type ConfirmJob = { targetId: string; attempt: number }

export async function enqueueDueComment(
  boss: PgBoss,
  targetId: string,
  at: Date,
): Promise<void> {
  await boss.send(POST_DUE_COMMENT, { targetId } satisfies DueCommentJob, {
    startAfter: at,
    retryLimit: 0,
  })
}

export async function enqueueBackfillComment(
  boss: PgBoss,
  targetId: string,
  at: Date,
): Promise<void> {
  await boss.send(BACKFILL_COMMENT, { targetId } satisfies BackfillCommentJob, {
    startAfter: at,
    retryLimit: 0,
  })
}

export async function enqueueConfirm(
  boss: PgBoss,
  targetId: string,
  at: Date,
  attempt = 1,
): Promise<void> {
  await boss.send(
    CONFIRM_FB_PUBLISHED,
    { targetId, attempt } satisfies ConfirmJob,
    { startAfter: at, retryLimit: 0 },
  )
}

export type BioBatchJob = { batchId: string; action: 'apply' | 'undo' }
export async function enqueueBioBatch(boss: PgBoss, job: BioBatchJob) {
  const id = await boss.send(BIO_BATCH, job, { retryLimit: 0 })
  if (id === null) throw new Error('Bio job was not queued')
}
