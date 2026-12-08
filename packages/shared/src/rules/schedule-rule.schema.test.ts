import { describe, expect, it } from 'vitest'
import { scheduleRuleSchema } from './schedule-rule.schema'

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
})
