import type { PageDto, PoolKind } from '@tap/shared'
import { usePalette } from '../../../shared/ui/atoms/design'
import type { PoolSummary } from '../../pools/pools.api'

export type PoolSummaries = Record<string, PoolSummary | undefined>

export type PoolCoverage = {
  /** Kho có mục, theo tên (không lặp). */
  usable: string[]
  /** Kho đã gán nhưng chưa có mục nào, theo tên (không lặp). */
  empty: string[]
  /** Trang không có kho loại này (đã tải xong tóm tắt). */
  missing: PageDto[]
  /** Mọi trang đã chọn đều có kho có mục. */
  all: boolean
  /** Ít nhất một trang đã chọn có kho có mục. */
  some: boolean
}

/** Kho sẽ bốc cho các trang đã chọn, theo một loại (caption/comment/link). */
export function poolCoverage(
  kind: PoolKind,
  pages: PageDto[],
  summaries: PoolSummaries,
): PoolCoverage {
  const usable = new Set<string>()
  const empty = new Set<string>()
  const missing: PageDto[] = []
  let usableCount = 0
  for (const pg of pages) {
    const s = summaries[pg.id]
    if (!s) continue
    const pool = s[kind]
    if (!pool) missing.push(pg)
    else if (pool.itemCount === 0) empty.add(pool.poolName)
    else {
      usable.add(pool.poolName)
      usableCount += 1
    }
  }
  return {
    usable: [...usable],
    empty: [...empty],
    missing,
    all: pages.length > 0 && usableCount === pages.length,
    some: usableCount > 0,
  }
}

/**
 * Ghi chú dưới ô nhập khi ô đang trống: kho nào sẽ được bốc, trang nào không có
 * kho, và cảnh báo kho đã gán mà chưa có mục (không bốc được gì).
 */
export function PoolNote({
  coverage,
  showMissing = true,
}: {
  coverage: PoolCoverage
  /** Link chỉ bốc một lần cho cả bài nên không cần liệt kê trang thiếu kho. */
  showMissing?: boolean
}) {
  const p = usePalette()
  const { usable, empty, missing } = coverage
  if (usable.length === 0 && empty.length === 0) return null
  const quote = (names: string[]) => names.map((n) => `"${n}"`).join(', ')
  return (
    <div
      style={{
        marginTop: 8,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        fontSize: 13,
        lineHeight: 1.5,
      }}
    >
      {usable.length > 0 && (
        <span style={{ color: p.muted }}>
          Để trống sẽ bốc từ kho {quote(usable)}
          {showMissing && missing.length > 0
            ? ` · ${missing.map((x) => x.name).join(', ')} không có kho`
            : ''}
        </span>
      )}
      {empty.length > 0 && (
        <span role="alert" style={{ color: p.amber }}>
          Kho {quote(empty)} đang trống, chưa có mục để bốc. Hãy thêm mục ở Kho
          nội dung hoặc nhập trực tiếp.
        </span>
      )}
    </div>
  )
}
