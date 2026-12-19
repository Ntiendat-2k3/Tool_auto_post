/** Một bài đã hẹn hoặc vừa đăng, của bất kỳ trang nào. */
export type BusyEntry = { pageId: string; at: Date }

/** Giãn cách toàn hệ thống và độ lệch giờ khi lập lịch. */
export type Pacing = {
  globalBusy: BusyEntry[]
  globalGapMinutes: number
  jitterMinutes: number
}

export const NO_PACING: Pacing = {
  globalBusy: [],
  globalGapMinutes: 0,
  jitterMinutes: 0,
}

const MINUTE_MS = 60_000
const MAX_STEPS = 24 * 60

/**
 * Đẩy mốc về sau từng phút cho tới khi cách mọi bài trong `globalBusy` ít nhất
 * `globalGapMinutes`; mỗi bước áp lại `shift` (tránh giờ đêm).
 */
export function pushPastGlobalGap(
  ms: number,
  pacing: Pacing,
  shift: (ms: number) => number,
): number {
  const gap = pacing.globalGapMinutes * MINUTE_MS
  let t = shift(ms)
  if (gap <= 0) return t
  const others = pacing.globalBusy.map((e) => e.at.getTime())
  for (let i = 0; i < MAX_STEPS; i++) {
    if (!others.some((g) => Math.abs(t - g) < gap)) return t
    t = shift(t + MINUTE_MS)
  }
  return t
}

const DAY_MS = 24 * 60 * MINUTE_MS

/** Nguồn dữ liệu để dựng `Pacing` lúc lập lịch. */
export type PacingSource = {
  busyAll(from: Date, to: Date): Promise<BusyEntry[]>
  getSchedulingParams(): Promise<{
    globalGapMinutes: number
    jitterMinutes: number
  }>
}

/** Nạp bài của mọi trang trong [now − 1 ngày, now + 15 ngày] và hai cài đặt. */
export async function loadPacing(
  src: PacingSource | undefined,
  now: Date,
): Promise<Pacing> {
  if (!src) return NO_PACING
  const t = now.getTime()
  const [globalBusy, params] = await Promise.all([
    src.busyAll(new Date(t - DAY_MS), new Date(t + 15 * DAY_MS)),
    src.getSchedulingParams(),
  ])
  return {
    globalBusy,
    globalGapMinutes: params.globalGapMinutes,
    jitterMinutes: params.jitterMinutes,
  }
}
