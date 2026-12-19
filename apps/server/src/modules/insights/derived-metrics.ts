/**
 * Chỉ số tool tự tính cho bảng nội dung, vì Facebook không trả qua API
 * (xem docs/report/2026-12-19-so-lieu-noi-dung.md).
 */

/** Số bài tối thiểu cùng trang + cùng loại để so sánh phân phối có ý nghĩa. */
export const MIN_PEERS = 3

/**
 * Tỉ lệ người còn xem tại giây `sec` từ biểu đồ giữ chân (các mốc chia đều
 * thời lượng video), nội suy tuyến tính giữa hai mốc. null khi không suy được.
 */
export function retentionAt(
  retention: number[] | null,
  lengthSec: number | null,
  sec: number,
): number | null {
  if (!retention || retention.length < 2 || !lengthSec || sec > lengthSec)
    return null
  const pos = (sec / lengthSec) * (retention.length - 1)
  const i = Math.floor(pos)
  const a = retention[i] as number
  const b = retention[Math.min(i + 1, retention.length - 1)] as number
  return a + (b - a) * (pos - i)
}

/** Ước tính số lượt xem kéo dài ít nhất `sec` giây = lượt phát × tỉ lệ còn xem tại giây đó. */
export function estimateViewsAtLeast(
  plays: number | null,
  retention: number[] | null,
  lengthSec: number | null,
  sec: number,
): number | null {
  if (plays == null) return null
  const share = retentionAt(retention, lengthSec, sec)
  return share == null ? null : Math.round(plays * share)
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2
    ? (s[m] as number)
    : ((s[m - 1] as number) + (s[m] as number)) / 2
}

/**
 * Phân phối: lượt xem của bài ÷ trung vị lượt xem các bài cùng trang, cùng loại
 * trong 30 ngày. 2 = gấp đôi bài bình thường, 0,5 = bằng một nửa.
 */
export function distributionOf<
  T extends { pageId: string; kind: string; views: number | null },
>(posts: T[], peers: T[]): Map<T, number | null> {
  const groups = new Map<string, number[]>()
  for (const p of peers) {
    if (p.views == null) continue
    const k = `${p.pageId}|${p.kind}`
    const list = groups.get(k) ?? []
    list.push(p.views)
    groups.set(k, list)
  }
  const out = new Map<T, number | null>()
  for (const p of posts) {
    const g = groups.get(`${p.pageId}|${p.kind}`) ?? []
    const med = g.length >= MIN_PEERS ? median(g) : null
    out.set(
      p,
      p.views == null || med == null || med === 0 ? null : p.views / med,
    )
  }
  return out
}
