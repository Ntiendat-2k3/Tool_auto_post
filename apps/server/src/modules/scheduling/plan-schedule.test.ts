import { describe, expect, it } from 'vitest'
import { NO_PACING } from './pacing'
import { planSchedule, ScheduleError } from './plan-schedule'

const base = {
  spacing: { minMinutes: 3, maxMinutes: 8 },
  slotsByPage: {},
  busyByPage: {},
  rng: () => 0,
}
const iso = (rows: { scheduledAt: Date }[]) =>
  rows.map((r) => r.scheduledAt.toISOString())

describe('planSchedule', () => {
  it('now: cách nhau theo gap tối thiểu', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    const r = planSchedule({
      ...base,
      mode: 'now',
      pageIds: ['a', 'b', 'c'],
      now,
    })
    expect(r.map((x) => x.pageId)).toEqual(['a', 'b', 'c'])
    expect(iso(r)).toEqual([
      '2026-12-08T01:00:00.000Z',
      '2026-12-08T01:03:00.000Z',
      '2026-12-08T01:06:00.000Z',
    ])
  })

  it('làm tròn gap: rng=0.5 => round(5.5)=6 phút', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    const r = planSchedule({
      ...base,
      rng: () => 0.5,
      mode: 'now',
      pageIds: ['a', 'b', 'c'],
      now,
    })
    expect(iso(r)).toEqual([
      '2026-12-08T01:00:00.000Z',
      '2026-12-08T01:06:00.000Z',
      '2026-12-08T01:12:00.000Z',
    ])
  })

  it('at: bắt đầu đúng tại at', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    const at = new Date('2026-12-08T05:00:00Z')
    const r = planSchedule({
      ...base,
      mode: 'at',
      at,
      pageIds: ['a', 'b'],
      now,
    })
    expect(iso(r)).toEqual([
      '2026-12-08T05:00:00.000Z',
      '2026-12-08T05:03:00.000Z',
    ])
  })

  it('at ở quá khứ => at_in_past', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    const at = new Date('2026-12-08T00:00:00Z')
    expect(() =>
      planSchedule({ ...base, mode: 'at', at, pageIds: ['a'], now }),
    ).toThrowError(expect.objectContaining({ code: 'at_in_past' }))
  })

  it('mode at thiếu at => at_required', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    expect(() =>
      planSchedule({ ...base, mode: 'at', pageIds: ['a'], now }),
    ).toThrowError(expect.objectContaining({ code: 'at_required' }))
  })

  it('pageIds rỗng => []', () => {
    expect(
      planSchedule({ ...base, mode: 'now', pageIds: [], now: new Date() }),
    ).toEqual([])
  })

  it('rule: tắt đăng ngay, 3 bài cùng trang lần lượt sau 1, 2 và 3 giờ', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    const r = planSchedule({
      ...base,
      mode: 'rule',
      pageIds: ['a', 'a', 'a'],
      now,
      rulesByPage: {
        a: {
          type: 'interval',
          intervalMinutes: 60,
          firstPostImmediately: false,
          quietHours: false,
        },
      },
      lastByPage: { a: null },
    })
    expect(iso(r)).toEqual([
      '2026-12-08T02:00:00.000Z',
      '2026-12-08T03:00:00.000Z',
      '2026-12-08T04:00:00.000Z',
    ])
  })

  it('rule: trang không có quy tắc => no_rule', () => {
    expect(() =>
      planSchedule({
        ...base,
        mode: 'rule',
        pageIds: ['a'],
        now: new Date(),
        rulesByPage: {},
      }),
    ).toThrowError(expect.objectContaining({ code: 'no_rule', pageId: 'a' }))
  })

  it('slots: 07:00 giờ VN sau now', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    const r = planSchedule({
      ...base,
      mode: 'slots',
      pageIds: ['a'],
      now,
      slotsByPage: {
        a: [{ timeOfDay: '07:00', weekdays: [0, 1, 2, 3, 4, 5, 6] }],
      },
    })
    expect(iso(r)).toEqual(['2026-12-09T00:00:00.000Z'])
  })

  it('slots: chỉ thứ Hai, now là thứ Ba => thứ Hai tuần sau', () => {
    const now = new Date('2026-12-08T01:00:00Z') // Thứ Ba
    const r = planSchedule({
      ...base,
      mode: 'slots',
      pageIds: ['a'],
      now,
      slotsByPage: { a: [{ timeOfDay: '07:00', weekdays: [1] }] },
    })
    expect(iso(r)).toEqual(['2026-12-14T00:00:00.000Z'])
  })

  it('slots: khung bận => nhảy sang khung kế tiếp', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    const r = planSchedule({
      ...base,
      mode: 'slots',
      pageIds: ['a'],
      now,
      slotsByPage: {
        a: [{ timeOfDay: '07:00', weekdays: [0, 1, 2, 3, 4, 5, 6] }],
      },
      busyByPage: { a: [new Date('2026-12-09T00:00:30Z')] },
    })
    expect(iso(r)).toEqual(['2026-12-10T00:00:00.000Z'])
  })

  it('slots: trang không có khung => no_slots kèm pageId', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    let err: unknown
    try {
      planSchedule({
        ...base,
        mode: 'slots',
        pageIds: ['a', 'x'],
        now,
        slotsByPage: { a: [{ timeOfDay: '07:00', weekdays: [1, 2] }], x: [] },
      })
    } catch (e) {
      err = e
    }
    expect(err).toBeInstanceOf(ScheduleError)
    expect(err).toMatchObject({ code: 'no_slots', pageId: 'x' })
  })

  it('slots: không còn khung trống trong 14 ngày => no_slots', () => {
    const now = new Date('2026-12-08T01:00:00Z')
    expect(() =>
      planSchedule({
        ...base,
        mode: 'slots',
        pageIds: ['a'],
        now,
        slotsByPage: { a: [{ timeOfDay: '07:00', weekdays: [1] }] },
        busyByPage: {
          a: [
            new Date('2026-12-14T00:00:00Z'),
            new Date('2026-12-21T00:00:00Z'),
          ],
        },
      }),
    ).toThrowError(expect.objectContaining({ code: 'no_slots', pageId: 'a' }))
  })

  it('nhiều trang cùng lúc cách nhau globalGap', () => {
    const vn = (t: string) => new Date(`${t}:00+07:00`)
    const every60 = {
      type: 'interval' as const,
      intervalMinutes: 60,
      firstPostImmediately: false,
      quietHours: false,
    }
    const [a, b] = planSchedule({
      ...base,
      mode: 'rule',
      pageIds: ['p1', 'p2'],
      now: vn('2026-12-08T09:00'),
      rulesByPage: { p1: every60, p2: every60 },
      lastByPage: { p1: vn('2026-12-08T09:00'), p2: vn('2026-12-08T09:00') },
      pacing: { ...NO_PACING, globalGapMinutes: 4 },
    })
    expect(
      (b?.scheduledAt.getTime() ?? 0) - (a?.scheduledAt.getTime() ?? 0),
    ).toBe(4 * 60_000)
  })
})
