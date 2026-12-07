import { describe, expect, it } from 'vitest'
import { createHealthService } from './health.service'

const now = () => new Date('2026-01-01T00:00:00Z')

describe('health service', () => {
  it('db ok khi ping thành công', async () => {
    const svc = createHealthService({ pingDb: async () => {}, now })
    expect(await svc.check()).toEqual({
      api: 'ok',
      db: 'ok',
      checkedAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('db error khi ping lỗi, không ném ra ngoài', async () => {
    const svc = createHealthService({
      pingDb: async () => {
        throw new Error('down')
      },
      now,
    })
    expect((await svc.check()).db).toBe('error')
  })
})
