import type { ContentMode, PageDto, PoolKind } from '@tap/shared'
import { usePalette } from '../../../shared/ui/atoms/design'
import type { PoolSummary } from '../../pools/pools.api'

export type PoolSummaries = Record<string, PoolSummary | undefined>

export type FolderModeNote = {
  pageName: string
  mode: ContentMode
  poolName: string | null
  linkedLinkPoolName: string | null
}

export type PoolCoverage = {
  /** Kho có mục, theo tên (không lặp). */
  usable: string[]
  /** Kho đã gán nhưng chưa có mục nào, theo tên (không lặp). */
  empty: string[]
  /** Trang không có kho loại này (đã tải xong tóm tắt). */
  missing: PageDto[]
  /** Mọi trang đã chọn đều có kho có mục (và hỗ trợ bốc tự động ở Composer). */
  all: boolean
  /** Ít nhất một trang đã chọn có kho có mục (và hỗ trợ bốc tự động ở Composer). */
  some: boolean
  /** Tên Link Pool gắn kèm (khi dùng kho random hoặc filename_link*). */
  linkedLinkPools: string[]
  /** Các trang đặt chế độ chỉ áp dụng cho thư mục nhập (filename*, sequential). */
  folderOnlyModes: FolderModeNote[]
}

const FOLDER_MODE_LABEL: Record<ContentMode, string> = {
  filename: 'Tên tệp',
  random: 'Ngẫu nhiên',
  sequential: 'Khớp STT',
  filename_link: 'Tên tệp + Link',
  filename_link_inline: 'Tên tệp + Link chung 1 dòng',
}

function isFolderOnlyMode(
  mode: ContentMode | null | undefined,
): mode is ContentMode {
  return (
    mode === 'filename' ||
    mode === 'filename_link' ||
    mode === 'filename_link_inline' ||
    mode === 'sequential'
  )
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
  const linkedLinkPools = new Set<string>()
  const folderOnlyModes: FolderModeNote[] = []
  let usableCount = 0

  for (const pg of pages) {
    const s = summaries[pg.id]
    if (!s) continue

    if (kind === 'caption' && isFolderOnlyMode(s.contentMode)) {
      folderOnlyModes.push({
        pageName: pg.name,
        mode: s.contentMode,
        poolName: s.caption?.poolName ?? null,
        linkedLinkPoolName: s.linkedLinkPoolName ?? null,
      })
      if (s.linkedLinkPoolName) linkedLinkPools.add(s.linkedLinkPoolName)
      continue
    }

    const pool = s[kind]
    if (!pool) missing.push(pg)
    else if (pool.itemCount === 0) empty.add(pool.poolName)
    else {
      usable.add(pool.poolName)
      usableCount += 1
      if (kind === 'caption' && s.linkedLinkPoolName) {
        linkedLinkPools.add(s.linkedLinkPoolName)
      }
    }
  }

  return {
    usable: [...usable],
    empty: [...empty],
    missing,
    all: pages.length > 0 && usableCount === pages.length,
    some: usableCount > 0,
    linkedLinkPools: [...linkedLinkPools],
    folderOnlyModes,
  }
}

/**
 * Ghi chú dưới ô nhập khi ô đang trống: kho nào sẽ được bốc, trang nào đang đặt
 * chế độ thư mục nhập (`filename*`, `sequential`), Link Pool đi kèm, trang nào
 * không có kho, và cảnh báo kho đã gán mà chưa có mục.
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
  const { usable, empty, missing, linkedLinkPools, folderOnlyModes } = coverage
  if (
    usable.length === 0 &&
    empty.length === 0 &&
    folderOnlyModes.length === 0
  ) {
    return null
  }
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
          {linkedLinkPools.length > 0
            ? ` · kèm Link Pool ${quote(linkedLinkPools)}`
            : ''}
          {showMissing && missing.length > 0
            ? ` · ${missing.map((x) => x.name).join(', ')} không có kho`
            : ''}
        </span>
      )}
      {folderOnlyModes.map((item) => {
        const poolPart = item.poolName ? ` ("${item.poolName}")` : ''
        const linkPart = item.linkedLinkPoolName
          ? ` · Link Pool: "${item.linkedLinkPoolName}"`
          : ''
        return (
          <span key={item.pageName} style={{ color: p.sky }}>
            {item.pageName}: đang đặt chế độ {FOLDER_MODE_LABEL[item.mode]}
            {poolPart}
            {linkPart} (chỉ áp dụng cho thư mục nhập; khi soạn bài hãy nhập nội
            dung trực tiếp).
          </span>
        )
      })}
      {empty.length > 0 && (
        <span role="alert" style={{ color: p.amber }}>
          Kho {quote(empty)} đang trống, chưa có mục để bốc. Hãy thêm mục ở Kho
          nội dung hoặc nhập trực tiếp.
        </span>
      )}
    </div>
  )
}
