import type { NaturalRule } from '@tap/shared'

/** Số giả ngẫu nhiên ổn định trong [0,1) cho (trang, ngày): FNV-1a 32 bit. */
export function seededUnit(pageId: string, ymd: string): number {
  let h = 0x811c9dc5
  for (const ch of `${pageId}|${ymd}`) {
    h ^= ch.charCodeAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h / 2 ** 32
}

/** Hạn mức bài của trang trong ngày `ymd`, lập lại nhiều lần vẫn ra cùng số. */
export function dailyQuota(
  rule: NaturalRule,
  pageId: string,
  ymd: string,
): number {
  const { min, max } = rule.postsPerDay
  return min + Math.floor(seededUnit(pageId, ymd) * (max - min + 1))
}
