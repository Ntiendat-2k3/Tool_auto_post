import { TZDate } from '@date-fns/tz'
import { type NaturalRule, QUIET_HOURS } from '@tap/shared'
import type { Pacing } from './pacing'
import { ScheduleError } from './plan-schedule'
import { dailyQuota } from './seeded'

const MINUTE_MS = 60_000
const DAYS = 14

const toMin = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return h * 60 + m
}

const pad = (n: number) => String(n).padStart(2, '0')

function ymdOf(ms: number, tz: string): string {
  const d = new TZDate(ms, tz)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function isQuiet(ms: number, tz: string): boolean {
  const d = new TZDate(ms, tz)
  const m = d.getHours() * 60 + d.getMinutes()
  return m >= toMin(QUIET_HOURS.start) || m < toMin(QUIET_HOURS.end)
}

/**
 * Mốc kế tiếp cho quy tắc "Tự nhiên": lấp ngày sớm nhất còn dưới hạn mức. Các
 * khung của ngày ghép thành một trục phút, chia thành `q` đoạn đều; bài mới vào
 * đoạn trống đầu tiên, giờ chọn ngẫu nhiên trong các phút hợp lệ của đoạn đó.
 */
export function nextNaturalSlot(input: {
  rule: NaturalRule
  pageId: string
  now: Date
  busy: Date[]
  pacing: Pacing
  rng: () => number
  timeZone: string
}): Date {
  const { rule, pageId, pacing, rng, timeZone: tz } = input
  const nowMs = input.now.getTime()
  const ownSet = new Set<number>()
  for (const d of input.busy) ownSet.add(Math.floor(d.getTime() / MINUTE_MS))
  for (const e of pacing.globalBusy)
    if (e.pageId === pageId) ownSet.add(Math.floor(e.at.getTime() / MINUTE_MS))
  const own = [...ownSet].map((m) => m * MINUTE_MS)
  const others = pacing.globalBusy.map((e) => e.at.getTime())
  const minGap = rule.minGapMinutes * MINUTE_MS
  const globalGap = pacing.globalGapMinutes * MINUTE_MS
  const windows = [...rule.windows].sort(
    (a, b) => toMin(a.start) - toMin(b.start),
  )
  const start = new TZDate(nowMs, tz)

  for (let day = 0; day < DAYS; day++) {
    const at = (minuteOfDay: number) =>
      new TZDate(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + day,
        Math.floor(minuteOfDay / 60),
        minuteOfDay % 60,
        0,
        0,
        tz,
      ).getTime()
    const ymd = ymdOf(at(12 * 60), tz)
    const q = dailyQuota(rule, pageId, ymd)
    const ownToday = own.filter((t) => ymdOf(t, tz) === ymd)
    if (ownToday.length >= q) continue

    // Trục phút: mỗi khung là [axisStart, axisStart + len).
    const axis: { from: number; axisStart: number; len: number }[] = []
    let total = 0
    for (const w of windows) {
      const len = toMin(w.end) - toMin(w.start)
      axis.push({ from: at(toMin(w.start)), axisStart: total, len })
      total += len
    }
    const segLen = total / q
    const posOf = (t: number) => {
      for (const a of axis)
        if (t >= a.from && t < a.from + a.len * MINUTE_MS)
          return a.axisStart + (t - a.from) / MINUTE_MS
      return null
    }
    const filled = new Set<number>()
    for (const t of ownToday) {
      const p = posOf(t)
      if (p !== null) filled.add(Math.min(q - 1, Math.floor(p / segLen)))
    }
    const timeAt = (p: number) => {
      const a = axis.find((x) => p >= x.axisStart && p < x.axisStart + x.len)
      return a ? a.from + (p - a.axisStart) * MINUTE_MS : null
    }

    for (let k = 0; k < q; k++) {
      if (filled.has(k)) continue
      const cand: number[] = []
      for (
        let p = Math.ceil(k * segLen);
        p < Math.ceil((k + 1) * segLen);
        p++
      ) {
        const t = timeAt(p)
        if (t === null || t < nowMs) continue
        if (rule.quietHours && isQuiet(t, tz)) continue
        if (own.some((o) => Math.abs(t - o) < minGap)) continue
        if (globalGap > 0 && others.some((g) => Math.abs(t - g) < globalGap))
          continue
        cand.push(t)
      }
      if (cand.length > 0) {
        const pick = cand[Math.floor(rng() * cand.length)] ?? cand[0]
        return new Date(pick as number)
      }
    }
  }
  throw new ScheduleError('no_slots')
}
