import { describe, expect, it, vi } from 'vitest'
import type { RaiseAlert } from '../alerts/raise-alert'
import { createNotifier, TELEGRAM_SEND_FAILED } from './notifier'
import { createTelegramClient } from './telegram-client'

function setup(configured: boolean, fetchFake: ReturnType<typeof vi.fn>) {
  const raised: Parameters<RaiseAlert>[0][] = []
  let lastSeen: Date | null = null
  const t0 = new Date('2026-12-08T10:00:00Z')
  let now = t0
  const notifier = createNotifier({
    settings: {
      getTelegramConfig: async () =>
        configured ? { token: 'tok', chatId: '42', dailySummary: true } : null,
    },
    client: (token) =>
      createTelegramClient({
        fetch: fetchFake as unknown as typeof fetch,
        token,
      }),
    alerts: {
      raise: async (a) => {
        raised.push(a)
        lastSeen = now
      },
      lastSeen: async () => lastSeen,
      resolve: async () => {
        lastSeen = null
      },
    },
    now: () => now,
    log: () => {},
  })
  return {
    notifier,
    raised,
    advance: (ms: number) => (now = new Date(+now + ms)),
  }
}

const target = { id: 't1', pageId: 'p1', message: 'Token hỏng' }

describe('notifier', () => {
  it('fetch ném lỗi ⇒ không ném, một cảnh báo; lần hai cùng giờ không ghi thêm', async () => {
    const fetchFake = vi.fn(async () => {
      throw new Error('mạng đứt')
    })
    const { notifier, raised, advance } = setup(true, fetchFake)
    await expect(notifier.notifyFailed(target)).resolves.toBeUndefined()
    expect(raised).toHaveLength(1)
    expect(raised[0]).toMatchObject({
      code: TELEGRAM_SEND_FAILED,
      severity: 'minor',
    })
    await notifier.notifyFailed(target)
    expect(raised).toHaveLength(1)
    advance(61 * 60_000)
    await notifier.notifyFailed(target)
    expect(raised).toHaveLength(2)
  })

  it('chưa cấu hình bot ⇒ không gọi fetch', async () => {
    const fetchFake = vi.fn()
    const { notifier } = setup(false, fetchFake)
    await notifier.notifyFailed(target)
    await notifier.notifyAlerts([
      {
        code: 'x',
        scope: '',
        severity: 'blocking',
        message: 'm',
        fixHint: 'h',
        fixPath: '/',
      },
    ])
    await notifier.notifyDaily({
      published: 0,
      failed: 0,
      missed: 0,
      pendingNext24h: 0,
      openAlerts: 0,
    })
    expect(fetchFake).not.toHaveBeenCalled()
  })
})
