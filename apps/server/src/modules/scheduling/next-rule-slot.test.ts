import type { ScheduleRule } from '@tap/shared'
import { describe, expect, it } from 'vitest'
import { nextRuleSlot } from './next-rule-slot'
import { NO_PACING, type Pacing } from './pacing'

// Giờ Việt Nam (UTC+7) -> Date
const vn = (s: string) => new Date(`${s}:00+07:00`)
const interval = (
  intervalMinutes: number,
  extra: Partial<{ firstPostImmediately: boolean; quietHours: boolean }> = {},
): ScheduleRule => ({
  type: 'interval',
  intervalMinutes,
  firstPostImmediately: false,
  quietHours: false,
  ...extra,
})
const base = { busy: [], isFirst: false }

describe('nextRuleSlot', () => {
  it.each([
    ['2026-12-08T09:00', '2026-12-08T11:00'],
    ['2026-12-08T21:30', '2026-12-09T06:00'],
  ])(
    'tắt đăng ngay, bài đầu lúc %s chờ đủ khoảng và tránh giờ đêm',
    (start, expected) => {
      expect(
        nextRuleSlot({
          ...base,
          isFirst: true,
          rule: interval(120, { quietHours: true }),
          now: vn(start),
          lastScheduled: null,
        }),
      ).toEqual(vn(expected))
    },
  )

  it('interval: lastScheduled + 6 giờ', () => {
    const r = nextRuleSlot({
      ...base,
      rule: interval(360),
      now: vn('2026-12-08T09:00'),
      lastScheduled: vn('2026-12-08T08:00'),
    })
    expect(r).toEqual(vn('2026-12-08T14:00'))
  })

  it('interval: bài đầu, firstPostImmediately => now', () => {
    const now = vn('2026-12-08T09:00')
    const r = nextRuleSlot({
      ...base,
      isFirst: true,
      rule: interval(360, { firstPostImmediately: true }),
      now,
      lastScheduled: null,
    })
    expect(r).toEqual(now)
  })

  it('interval: quietHours dời 23:30 sang 06:00 hôm sau', () => {
    const r = nextRuleSlot({
      ...base,
      rule: interval(120, { quietHours: true }),
      now: vn('2026-12-08T20:00'),
      lastScheduled: vn('2026-12-08T21:30'),
    })
    expect(r).toEqual(vn('2026-12-09T06:00'))
  })

  it('firstPostImmediately lúc 23:30 có quietHours => 06:00 hôm sau', () => {
    const r = nextRuleSlot({
      ...base,
      isFirst: true,
      rule: interval(120, { firstPostImmediately: true, quietHours: true }),
      now: vn('2026-12-08T23:30'),
      lastScheduled: null,
    })
    expect(r).toEqual(vn('2026-12-09T06:00'))
  })

  it('interval: quietHours tắt thì giữ 23:30', () => {
    const r = nextRuleSlot({
      ...base,
      rule: interval(120),
      now: vn('2026-12-08T20:00'),
      lastScheduled: vn('2026-12-08T21:30'),
    })
    expect(r).toEqual(vn('2026-12-08T23:30'))
  })

  const fixed: ScheduleRule = {
    type: 'fixed_slots',
    slots: [
      { timeOfDay: '09:30', weekdays: [0, 1, 2, 3, 4, 5, 6] },
      { timeOfDay: '20:00', weekdays: [0, 1, 2, 3, 4, 5, 6] },
    ],
    firstPostImmediately: false,
    quietHours: false,
  }

  it('fixed_slots: sau 21:00 => 09:30 ngày mai', () => {
    const r = nextRuleSlot({
      ...base,
      rule: fixed,
      now: vn('2026-12-08T21:00'),
      lastScheduled: null,
    })
    expect(r).toEqual(vn('2026-12-09T09:30'))
  })

  it('fixed_slots: 09:30 ngày mai bận => 20:00 ngày mai', () => {
    const r = nextRuleSlot({
      ...base,
      rule: fixed,
      now: vn('2026-12-08T21:00'),
      lastScheduled: null,
      busy: [vn('2026-12-09T09:30')],
    })
    expect(r).toEqual(vn('2026-12-09T20:00'))
  })

  const pacing = (p: Partial<Pacing>): Pacing => ({ ...NO_PACING, ...p })

  it('interval: cộng độ lệch trong [0, jitter]', () => {
    const r = nextRuleSlot({
      ...base,
      rule: interval(120),
      now: vn('2026-12-08T09:00'),
      lastScheduled: vn('2026-12-08T09:00'),
      pacing: pacing({ jitterMinutes: 15 }),
      rng: () => 0.99,
    })
    expect(r).toEqual(vn('2026-12-08T11:15'))
  })

  it('interval: trùng bài trang khác thì đẩy qua globalGap', () => {
    const r = nextRuleSlot({
      ...base,
      rule: interval(120),
      now: vn('2026-12-08T09:00'),
      lastScheduled: vn('2026-12-08T09:00'),
      rng: () => 0,
      pacing: pacing({
        globalGapMinutes: 4,
        globalBusy: [{ pageId: 'x', at: vn('2026-12-08T11:02') }],
      }),
    })
    expect(r).toEqual(vn('2026-12-08T11:06'))
  })

  it('giãn cách đẩy qua 23:00 với quietHours ⇒ 06:00 hôm sau', () => {
    const r = nextRuleSlot({
      ...base,
      rule: interval(120, { quietHours: true }),
      now: vn('2026-12-08T20:00'),
      lastScheduled: vn('2026-12-08T20:58'),
      rng: () => 0,
      pacing: pacing({
        globalGapMinutes: 4,
        globalBusy: [{ pageId: 'x', at: vn('2026-12-08T22:58') }],
      }),
    })
    expect(r).toEqual(vn('2026-12-09T06:00'))
  })

  it('fixed_slots: bài đã lệch 09:37 vẫn chặn khung 09:30', () => {
    const r = nextRuleSlot({
      ...base,
      rule: fixed,
      now: vn('2026-12-08T08:00'),
      lastScheduled: null,
      busy: [vn('2026-12-08T09:37')],
      rng: () => 0,
      pacing: pacing({ jitterMinutes: 15 }),
    })
    expect(r).toEqual(vn('2026-12-08T20:00'))
  })

  it('fixed_slots: bài lệch rồi bị đẩy thêm vì giãn cách (09:48) vẫn chặn khung 09:30', () => {
    const r = nextRuleSlot({
      ...base,
      rule: fixed,
      now: vn('2026-12-08T09:05'),
      lastScheduled: null,
      busy: [vn('2026-12-08T09:48')],
      rng: () => 0,
      pacing: pacing({ jitterMinutes: 15, globalGapMinutes: 4 }),
    })
    expect(r).toEqual(vn('2026-12-08T20:00'))
  })
})
