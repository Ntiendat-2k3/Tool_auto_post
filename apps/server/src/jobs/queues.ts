import type { PgBoss } from 'pg-boss'

export const PUBLISH_TARGET = 'publish-target'
/** Cao hơn nhiều so với thời gian upload video/reel dài nhất (mặc định pg-boss chỉ 15 phút). */
export const PUBLISH_EXPIRE_SECONDS = 2 * 60 * 60

export async function ensureQueues(boss: PgBoss): Promise<void> {
  const opts = { expireInSeconds: PUBLISH_EXPIRE_SECONDS }
  if (!(await boss.getQueue(PUBLISH_TARGET))) {
    await boss.createQueue(PUBLISH_TARGET, opts)
  } else {
    await boss.updateQueue(PUBLISH_TARGET, opts)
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
