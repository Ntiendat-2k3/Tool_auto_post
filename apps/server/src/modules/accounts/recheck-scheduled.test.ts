import { describe, expect, it, vi } from 'vitest'
import { GraphError } from '../facebook/graph-client'
import { recheckScheduledAfterTokenLoss } from './recheck-scheduled'

describe('recheckScheduledAfterTokenLoss', () => {
  it('bài còn trên Facebook thì giữ, bài mất thì đưa về hàng chờ', async () => {
    const enqueue = vi.fn(async () => {})
    const requeue = vi.fn(async () => true)
    const now = new Date('2026-12-19T10:00:00Z')
    const res = await recheckScheduledAfterTokenLoss(
      {
        targets: {
          scheduledOnFbBy: async () => [
            { id: 't1', fbPostId: 'P_1' },
            { id: 't2', fbPostId: 'P_2' },
          ],
          requeue,
        },
        pickToken: async () => ({ token: 'tok-b', accountId: 'b' }),
        graph: {
          get: async (path: string) => {
            if (path === '/P_1') return { id: 'P_1' }
            throw new GraphError('other', 'Unsupported get request', {
              code: 100,
            })
          },
        } as never,
        enqueue,
        now: () => now,
        log: () => {},
      },
      'p1',
      'u2',
    )
    expect(res).toEqual({ kept: 1, requeued: 1 })
    expect(requeue).toHaveBeenCalledWith('t2')
    expect(enqueue).toHaveBeenCalledWith('t2', now)
  })
})
