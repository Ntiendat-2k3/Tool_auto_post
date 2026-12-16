import type { PgBoss } from 'pg-boss'
import { describe, expect, it, vi } from 'vitest'
import {
  BACKFILL_COMMENT,
  enqueueBackfillComment,
  enqueueTarget,
  ensureQueues,
  PUBLISH_EXPIRE_SECONDS,
  PUBLISH_TARGET,
} from './queues'

describe('queues', () => {
  it('createQueue và send đều có expireInSeconds', async () => {
    const boss = {
      getQueue: vi.fn(async () => null),
      createQueue: vi.fn(async () => {}),
      updateQueue: vi.fn(async () => {}),
      send: vi.fn(async () => 'id'),
    }
    await ensureQueues(boss as unknown as PgBoss)
    expect(boss.createQueue).toHaveBeenCalledWith(PUBLISH_TARGET, {
      expireInSeconds: PUBLISH_EXPIRE_SECONDS,
    })
    await enqueueTarget(boss as unknown as PgBoss, 't', new Date())
    expect(
      (boss.send.mock.calls[0] as unknown[] | undefined)?.[2],
    ).toMatchObject({
      expireInSeconds: PUBLISH_EXPIRE_SECONDS,
    })
  })
  it('tạo queue BACKFILL_COMMENT và enqueueBackfillComment gửi đúng job', async () => {
    const boss = {
      getQueue: vi.fn(async () => null),
      createQueue: vi.fn(async () => {}),
      updateQueue: vi.fn(async () => {}),
      send: vi.fn(async () => 'id'),
    }
    await ensureQueues(boss as unknown as PgBoss)
    expect(boss.createQueue).toHaveBeenCalledWith(BACKFILL_COMMENT, {
      expireInSeconds: PUBLISH_EXPIRE_SECONDS,
    })
    const at = new Date('2026-12-16T05:00:00Z')
    await enqueueBackfillComment(boss as unknown as PgBoss, 't-backfill', at)
    expect(boss.send).toHaveBeenCalledWith(
      BACKFILL_COMMENT,
      { targetId: 't-backfill' },
      { startAfter: at, retryLimit: 0 },
    )
  })
  it('queue đã có thì updateQueue', async () => {
    const boss = {
      getQueue: vi.fn(async () => ({})),
      createQueue: vi.fn(),
      updateQueue: vi.fn(async () => {}),
    }
    await ensureQueues(boss as unknown as PgBoss)
    expect(boss.createQueue).not.toHaveBeenCalled()
    expect(boss.updateQueue).toHaveBeenCalledWith(PUBLISH_TARGET, {
      expireInSeconds: PUBLISH_EXPIRE_SECONDS,
    })
  })
})

it('queues bio without retries', async () => {
  const { BIO_BATCH, enqueueBioBatch } = await import('./queues')
  const send = vi.fn().mockResolvedValue('job')
  const job = { batchId: 'b', action: 'apply' } as const
  await enqueueBioBatch({ send } as unknown as PgBoss, job)
  expect(send).toHaveBeenCalledWith(BIO_BATCH, job, { retryLimit: 0 })
})

it('rejects a null job id', async () => {
  const { enqueueBioBatch } = await import('./queues')
  await expect(
    enqueueBioBatch(
      { send: vi.fn().mockResolvedValue(null) } as unknown as PgBoss,
      { batchId: 'b', action: 'apply' },
    ),
  ).rejects.toThrow()
})
