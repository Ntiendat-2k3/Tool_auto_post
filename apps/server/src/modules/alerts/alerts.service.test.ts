import { describe, expect, it, vi } from 'vitest'
import type { AlertFinding, AlertsRepository } from './alerts.repository'
import { createAlertsService } from './alerts.service'

const finding: AlertFinding = {
  code: 'token_invalid',
  scope: 'p1',
  severity: 'blocking',
  message: 'Token hỏng',
  fixHint: 'Nhập lại',
  fixPath: '/pages',
}

describe('alerts service', () => {
  it('hai run() đồng thời dùng chung một lượt, notifyAlerts gọi một lần', async () => {
    const repo = {
      upsert: vi.fn(async () => true),
      listUnresolved: async () => [],
      resolve: async () => {},
    } as unknown as AlertsRepository
    const notifyAlerts = vi.fn(async () => {})
    const svc = createAlertsService({
      repo,
      checks: () => [{ code: 'token_invalid', run: async () => [finding] }],
      notifyAlerts,
    })
    const [a, b] = await Promise.all([svc.run(), svc.run()])
    expect(a).toEqual([finding])
    expect(b).toEqual([finding])
    expect(notifyAlerts).toHaveBeenCalledTimes(1)
    expect(notifyAlerts).toHaveBeenCalledWith([finding])
  })
})
