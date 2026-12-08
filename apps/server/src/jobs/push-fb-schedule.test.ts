import { describe, expect, it, vi } from 'vitest'
import { pushFbSchedule } from './push-fb-schedule'

const NOW = new Date('2026-12-08T20:00:00Z')

describe('push-fb-schedule', () => {
  it('tìm target trong (now+10 phút, now+30 ngày] và gửi publish-target ngay', async () => {
    const queuedForFbPush = vi.fn(async () => [{ id: 'a' }, { id: 'b' }])
    const enqueue = vi.fn(async () => {})
    const n = await pushFbSchedule({
      targets: { queuedForFbPush },
      enqueue,
      now: () => NOW,
      log: () => {},
    })
    expect(queuedForFbPush).toHaveBeenCalledWith(
      new Date(NOW.getTime() + 10 * 60_000),
      new Date(NOW.getTime() + 30 * 24 * 60 * 60_000),
    )
    expect(enqueue.mock.calls).toEqual([
      ['a', NOW],
      ['b', NOW],
    ])
    expect(n).toBe(2)
  })
})
