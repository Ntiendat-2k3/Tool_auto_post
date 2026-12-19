import { NATURAL_DEFAULTS, type NaturalRule } from '@tap/shared'
import { describe, expect, it } from 'vitest'
import { nextNaturalSlot } from './natural-slot'
import { NO_PACING, type Pacing } from './pacing'
import { ScheduleError } from './plan-schedule'

const vn = (s: string) => new Date(`${s}:00+07:00`)
const vnAt = (d: number, h: number) =>
  new Date(Date.UTC(2026, 11, 20 + d, h - 7, 0))
const R: NaturalRule = { ...NATURAL_DEFAULTS, postsPerDay: { min: 2, max: 2 } }

const slot = (over: {
  now: Date
  busy: Date[]
  pacing?: Pacing
  rule?: NaturalRule
  rng?: () => number
}) =>
  nextNaturalSlot({
    rule: R,
    pageId: 'p1',
    pacing: NO_PACING,
    rng: () => 0,
    timeZone: 'Asia/Ho_Chi_Minh',
    ...over,
  })

describe('nextNaturalSlot', () => {
  it('ngày trống: bài đầu rơi vào đoạn đầu, trong khung', () => {
    expect(slot({ now: vn('2026-12-20T05:00'), busy: [] })).toEqual(
      vn('2026-12-20T07:00'),
    )
  })

  it('đoạn đầu đã có bài ⇒ bài sau ở đoạn thứ hai, cách >= minGap', () => {
    // 420 phút khung, 2 bài ⇒ đoạn 2 bắt đầu ở phút 210 của trục = 12:30
    expect(
      slot({ now: vn('2026-12-20T05:00'), busy: [vn('2026-12-20T07:00')] }),
    ).toEqual(vn('2026-12-20T12:30'))
  })

  it('đủ hạn mức ⇒ sang ngày sau', () => {
    const busy = [vn('2026-12-20T07:00'), vn('2026-12-20T19:00')]
    expect(slot({ now: vn('2026-12-20T05:00'), busy })).toEqual(
      vn('2026-12-21T07:00'),
    )
  })

  it('bài đã đăng (chỉ có trong globalBusy của trang) vẫn tính hạn mức', () => {
    const pacing = {
      ...NO_PACING,
      globalBusy: [{ pageId: 'p1', at: vn('2026-12-20T07:10') }],
    }
    const r = slot({ now: vn('2026-12-20T10:00'), busy: [], pacing })
    expect(r.getTime()).toBeGreaterThanOrEqual(vn('2026-12-20T12:30').getTime())
    expect(
      r.getTime() - vn('2026-12-20T07:10').getTime(),
    ).toBeGreaterThanOrEqual(120 * 60_000)
  })

  it('tôn trọng globalGap với bài trang khác', () => {
    const pacing = {
      ...NO_PACING,
      globalGapMinutes: 4,
      globalBusy: [{ pageId: 'p2', at: vn('2026-12-20T07:00') }],
    }
    expect(slot({ now: vn('2026-12-20T05:00'), busy: [], pacing })).toEqual(
      vn('2026-12-20T07:04'),
    )
  })

  it('14 ngày kín ⇒ no_slots', () => {
    const busy = Array.from({ length: 14 }, (_, d) =>
      [7, 19].map((h) => vnAt(d, h)),
    ).flat()
    expect(() => slot({ now: vn('2026-12-20T05:00'), busy })).toThrow(
      ScheduleError,
    )
  })
})
