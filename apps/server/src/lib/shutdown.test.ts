import { describe, expect, it } from 'vitest'
import { createShutdown } from './shutdown'

function setup(failAt?: string) {
  const calls: string[] = []
  const step = (n: string) => async () => {
    calls.push(n)
    if (n === failAt) throw new Error(n)
  }
  const shutdown = createShutdown({
    closeServer: step('server'),
    stopBoss: step('boss'),
    endPool: step('pool'),
  })
  return { calls, shutdown }
}

describe('shutdown', () => {
  it('tắt đúng thứ tự, exit 0, gọi lặp chỉ chạy một lần', async () => {
    const { calls, shutdown } = setup()
    const [a, b] = await Promise.all([shutdown(), shutdown()])
    expect([a, b]).toEqual([0, 0])
    expect(calls).toEqual(['server', 'boss', 'pool'])
  })
  it('một bước lỗi thì exit 1', async () => {
    const { calls, shutdown } = setup('boss')
    expect(await shutdown()).toBe(1)
    expect(calls).toEqual(['server', 'boss'])
  })
})
