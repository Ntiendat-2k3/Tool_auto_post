import type {
  AssignablePoolKind,
  CommentImageMode,
  CommentMode,
  ContentMode,
  PageDto,
} from '@tap/shared'
import { usePalette } from '../../../shared/ui/atoms/design'
import type { PoolSummary } from '../../pools/pools.api'

export type PoolSummaries = Record<string, PoolSummary | undefined>

export type FolderModeNote = {
  pageId: string
  pageName: string
  mode: ContentMode
  poolName: string | null
  linkedLinkPoolName: string | null
}

export type CommentConfigNote = {
  pageId: string
  pageName: string
  summaryText: string
  tone: 'muted' | 'sky'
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
  /** Tên Link Pool gắn kèm (khi dùng kho random). */
  linkedLinkPools: string[]
  /** Các trang đặt chế độ chỉ áp dụng cho thư mục nhập (filename*, sequential). */
  folderOnlyModes: FolderModeNote[]
  /** Chi tiết cấu hình comment của từng trang (khi kind === 'comment'). */
  commentConfigs: CommentConfigNote[]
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

function describeCommentConfig(
  pageName: string,
  s: PoolSummary,
): CommentConfigNote | null {
  const commentMode: CommentMode | null = s.commentMode ?? null
  const commentCount = s.commentCount ?? null
  const imageMode: CommentImageMode | null = s.imageMode ?? null
  const imagePoolName = s.imagePoolName ?? null
  const imageCount = s.imageCount ?? 1
  const poolName = s.comment?.poolName ?? null

  if (imageMode === 'folder_named' || imageMode === 'folder_silent') {
    const poolPart = imagePoolName ? ` · Kho "${imagePoolName}"` : ''
    return {
      pageId: pageName,
      pageName,
      summaryText: `${pageName}: Ảnh: ${imageMode} (${imageCount} ảnh)${poolPart}`,
      tone: 'muted',
    }
  }

  if (imageMode === 'stt') {
    const commentPart = poolName ? ` ("${poolName}")` : ''
    const imagePart = imagePoolName ? ` ("${imagePoolName}")` : ''
    return {
      pageId: pageName,
      pageName,
      summaryText: `${pageName}: Khớp STT${commentPart} · Ảnh: stt${imagePart} (chỉ áp dụng cho thư mục nhập)`,
      tone: 'sky',
    }
  }

  if (commentMode === 'none') {
    return {
      pageId: pageName,
      pageName,
      summaryText: `${pageName}: Không tự động comment (none)`,
      tone: 'muted',
    }
  }

  if (commentMode === 'filename') {
    return {
      pageId: pageName,
      pageName,
      summaryText: `${pageName}: comment theo Tên tệp (filename) · chỉ áp dụng cho thư mục nhập`,
      tone: 'sky',
    }
  }

  if (commentMode === 'sequential') {
    const poolPart = poolName ? ` ("${poolName}")` : ''
    return {
      pageId: pageName,
      pageName,
      summaryText: `${pageName}: comment Khớp STT (sequential)${poolPart} · chỉ áp dụng cho thư mục nhập`,
      tone: 'sky',
    }
  }

  if (commentMode === 'random' || (s.comment && commentCount !== null)) {
    const countLabel =
      commentCount !== null ? `${commentCount} comment/bài` : 'rải hết kho'
    const poolPart = poolName ? ` · Kho "${poolName}"` : ''
    return {
      pageId: pageName,
      pageName,
      summaryText: `${pageName}: ${countLabel}${poolPart}`,
      tone: 'muted',
    }
  }

  return null
}

/** Kho sẽ bốc cho các trang đã chọn, theo một loại (caption/comment/link). */
export function poolCoverage(
  kind: AssignablePoolKind,
  pages: PageDto[],
  summaries: PoolSummaries,
): PoolCoverage {
  const usable = new Set<string>()
  const empty = new Set<string>()
  const missing: PageDto[] = []
  const linkedLinkPools = new Set<string>()
  const folderOnlyModes: FolderModeNote[] = []
  const commentConfigs: CommentConfigNote[] = []
  let usableCount = 0

  for (const pg of pages) {
    const s = summaries[pg.id]
    if (!s) continue

    if (kind === 'caption' && isFolderOnlyMode(s.contentMode)) {
      folderOnlyModes.push({
        pageId: pg.id,
        pageName: pg.name,
        mode: s.contentMode,
        poolName: s.caption?.poolName ?? null,
        linkedLinkPoolName: s.linkedLinkPoolName ?? null,
      })
      continue
    }

    if (kind === 'comment') {
      const note = describeCommentConfig(pg.name, s)
      if (note) {
        commentConfigs.push({ ...note, pageId: pg.id })
      }
      if (s.imageMode === 'folder_named' || s.imageMode === 'folder_silent') {
        if (s.imagePoolName) {
          usable.add(s.imagePoolName)
          usableCount += 1
        }
        continue
      }
      if (
        s.commentMode === 'none' ||
        s.commentMode === 'filename' ||
        s.commentMode === 'sequential' ||
        s.imageMode === 'stt'
      ) {
        if (s.comment && s.comment.itemCount === 0) {
          empty.add(s.comment.poolName)
        }
        continue
      }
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
    commentConfigs,
  }
}

/**
 * Ghi chú dưới ô nhập khi ô đang trống: kho nào sẽ được bốc, trang nào đang đặt
 * chế độ thư mục nhập (`filename*`, `sequential`), cấu hình comment chi tiết,
 * Link Pool đi kèm, trang nào không có kho, và cảnh báo kho đã gán mà chưa có mục.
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
  const {
    usable,
    empty,
    missing,
    linkedLinkPools,
    folderOnlyModes,
    commentConfigs,
  } = coverage
  if (
    usable.length === 0 &&
    empty.length === 0 &&
    folderOnlyModes.length === 0 &&
    commentConfigs.length === 0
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
      {commentConfigs.map((item) => (
        <span
          key={item.pageId}
          style={{ color: item.tone === 'sky' ? p.sky : p.muted }}
        >
          {item.summaryText}
        </span>
      ))}
      {folderOnlyModes.map((item) => {
        const poolPart = item.poolName ? ` ("${item.poolName}")` : ''
        const linkPart = item.linkedLinkPoolName
          ? ` · Link Pool: "${item.linkedLinkPoolName}"`
          : ''
        return (
          <span key={item.pageId} style={{ color: p.sky }}>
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
