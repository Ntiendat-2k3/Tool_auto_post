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
