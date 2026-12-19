import { describe, expect, it } from 'vitest'
import { NATURAL_DEFAULTS, scheduleRuleSchema } from './schedule-rule.schema'

const base = { firstPostImmediately: false, quietHours: false }

describe('scheduleRuleSchema', () => {
  it('nhận interval hợp lệ', () => {
    expect(
      scheduleRuleSchema.safeParse({
        type: 'interval',
        intervalMinutes: 60,
        ...base,
      }).success,
    ).toBe(true)
  })
  it('interval dưới 5 phút thì fail', () => {
    expect(
      scheduleRuleSchema.safeParse({
        type: 'interval',
        intervalMinutes: 3,
        ...base,
      }).success,
    ).toBe(false)
  })
  it('nhận fixed_slots hợp lệ', () => {
    expect(
      scheduleRuleSchema.safeParse({
        type: 'fixed_slots',
        slots: [{ timeOfDay: '09:30', weekdays: [1, 3] }],
        ...base,
      }).success,
    ).toBe(true)
  })
  it('fixed_slots rỗng thì fail', () => {
    expect(
      scheduleRuleSchema.safeParse({ type: 'fixed_slots', slots: [], ...base })
        .success,
    ).toBe(false)
  })
  it('fixed_slots giờ 24:00 thì fail', () => {
    expect(
      scheduleRuleSchema.safeParse({
        type: 'fixed_slots',
        slots: [{ timeOfDay: '24:00', weekdays: [] }],
        ...base,
      }).success,
    ).toBe(false)
  })

  it('nhận quy tắc tự nhiên mặc định', () => {
    expect(scheduleRuleSchema.safeParse(NATURAL_DEFAULTS).success).toBe(true)
  })

  it('từ chối max < min, khung chồng nhau, start >= end', () => {
    const ok = (p: object) =>
      scheduleRuleSchema.safeParse({ ...NATURAL_DEFAULTS, ...p }).success
    expect(ok({ postsPerDay: { min: 3, max: 2 } })).toBe(false)
    expect(
      ok({
        windows: [
          { start: '07:00', end: '09:00' },
          { start: '08:30', end: '10:00' },
        ],
      }),
    ).toBe(false)
    expect(ok({ windows: [{ start: '09:00', end: '09:00' }] })).toBe(false)
  })
})
