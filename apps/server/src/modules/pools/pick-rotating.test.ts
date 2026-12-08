import { describe, expect, it } from 'vitest'
import { pickRotating } from './pick-rotating'

describe('pickRotating', () => {
  it('3 mục cùng round: 3 lần bốc ra đủ 3 mục khác nhau, lần 4 mới lặp', () => {
    const items = [
      { id: 'a', usedRound: 0 },
      { id: 'b', usedRound: 0 },
      { id: 'c', usedRound: 0 },
    ]
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      const r = pickRotating(items, () => 0)
      if (!r) throw new Error('null')
      seen.push(r.id)
      const it = items.find((x) => x.id === r.id)
      if (it) it.usedRound = r.newRound
    }
    expect(new Set(seen.slice(0, 3)).size).toBe(3)
    expect(seen[3]).toBeDefined()
    expect(items.map((i) => i.usedRound).sort()).toEqual([1, 1, 2])
  })

  it('danh sách rỗng ⇒ null', () => {
    expect(pickRotating([], Math.random)).toBeNull()
  })
})
