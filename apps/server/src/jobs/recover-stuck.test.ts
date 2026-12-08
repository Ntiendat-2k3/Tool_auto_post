import { describe, expect, it, vi } from 'vitest'
import type { PublishRepository } from '../modules/posts/publish.repository'
import { recoverStuckTargets } from './recover-stuck'
import { sweep } from './sweep'

const NOW = new Date('2026-12-08T10:00:00Z')
const ago = (m: number) => new Date(NOW.getTime() - m * 60_000)

type R = {
  id: string
  status: string
  startedAt?: Date
  scheduledAt?: Date
  msg?: string
}

function repo(rows: R[]): Pick<PublishRepository, 'failStuck' | 'dueQueued'> {
  return {
    failStuck: async (before, message, exclude = []) => {
      const n: { id: string; pageId: string }[] = []
      for (const r of rows) {
        if (
          r.status === 'publishing' &&
          r.startedAt &&
          r.startedAt < before &&
          !exclude.includes(r.id)
        ) {
          r.status = 'failed'
          r.msg = message
          n.push({ id: r.id, pageId: 'p' })
        }
      }
      return n
    },
    dueQueued: async (until) =>
      rows
        .filter(
          (r) =>
            r.status === 'queued' && r.scheduledAt && r.scheduledAt <= until,
        )
        .map((r) => ({ id: r.id, scheduledAt: r.scheduledAt as Date })),
  }
}

describe('recoverStuckTargets', () => {
  it('publishing 20 phút trước thì failed, 5 phút trước giữ nguyên', async () => {
    const rows: R[] = [
      { id: 'old', status: 'publishing', startedAt: ago(20) },
      { id: 'new', status: 'publishing', startedAt: ago(5) },
    ]
    const n = await recoverStuckTargets({ targets: repo(rows), now: () => NOW })
    expect(n.map((r) => r.id)).toEqual(['old'])
    expect(rows[0]).toMatchObject({
      status: 'failed',
      msg: 'Không rõ đã đăng hay chưa, hãy kiểm tra trên trang',
    })
    expect(rows[1]?.status).toBe('publishing')
  })
})

describe('sweep', () => {
  it('khôi phục kẹt và enqueue lại target sắp đến hạn', async () => {
    const soon = new Date(NOW.getTime() + 30_000)
    const rows: R[] = [
      { id: 'stuck', status: 'publishing', startedAt: ago(30) },
      { id: 'late', status: 'queued', scheduledAt: ago(10) },
      { id: 'soon', status: 'queued', scheduledAt: soon },
      {
        id: 'far',
        status: 'queued',
        scheduledAt: new Date(NOW.getTime() + 600_000),
      },
    ]
    const enqueue = vi.fn(async () => {})
    await sweep({ targets: repo(rows), enqueue, now: () => NOW, log: () => {} })
    expect(rows[0]?.status).toBe('failed')
    expect(enqueue).toHaveBeenCalledTimes(2)
    expect(enqueue).toHaveBeenCalledWith('late', NOW)
    expect(enqueue).toHaveBeenCalledWith('soon', soon)
  })

  it('bỏ qua target đang xử lý trong tiến trình', async () => {
    const rows: R[] = [
      { id: 'busy', status: 'publishing', startedAt: ago(40) },
      { id: 'dead', status: 'publishing', startedAt: ago(40) },
    ]
    await sweep({
      targets: repo(rows),
      enqueue: async () => {},
      now: () => NOW,
      log: () => {},
      inFlight: () => ['busy'],
    })
    expect(rows[0]?.status).toBe('publishing')
    expect(rows[1]?.status).toBe('failed')
  })

  it('enqueue lỗi một target không chặn các target còn lại', async () => {
    const rows: R[] = [
      { id: 'a', status: 'queued', scheduledAt: ago(1) },
      { id: 'b', status: 'queued', scheduledAt: ago(1) },
    ]
    const enqueue = vi.fn(async (id: string) => {
      if (id === 'a') throw new Error('db')
    })
    await sweep({ targets: repo(rows), enqueue, now: () => NOW, log: () => {} })
    expect(enqueue).toHaveBeenCalledTimes(2)
  })
})
