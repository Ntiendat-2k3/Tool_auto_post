import { NATURAL_DEFAULTS } from '@tap/shared'
import { describe, expect, it } from 'vitest'
import { dailyQuota, seededUnit } from './seeded'

describe('seeded', () => {
  it('cùng trang, cùng ngày ⇒ cùng giá trị; luôn trong [0,1)', () => {
    expect(seededUnit('p1', '2026-12-20')).toBe(seededUnit('p1', '2026-12-20'))
    for (const d of ['2026-12-20', '2026-12-21', '2026-12-22']) {
      expect(seededUnit('p1', d)).toBeGreaterThanOrEqual(0)
      expect(seededUnit('p1', d)).toBeLessThan(1)
    }
  })

  it('dailyQuota nằm trong [min, max] và ổn định', () => {
    const q = dailyQuota(NATURAL_DEFAULTS, 'p1', '2026-12-20')
    expect([2, 3]).toContain(q)
    expect(dailyQuota(NATURAL_DEFAULTS, 'p1', '2026-12-20')).toBe(q)
  })
})
