import type { PgBoss } from 'pg-boss'

export const PUBLISH_TARGET = 'publish-target'

export async function ensureQueues(boss: PgBoss): Promise<void> {
  if (!(await boss.getQueue(PUBLISH_TARGET))) {
    await boss.createQueue(PUBLISH_TARGET)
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
    { startAfter: at, retryLimit: 0 },
  )
}
