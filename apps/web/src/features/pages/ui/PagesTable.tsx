import { DeleteOutlined } from '@ant-design/icons'
import type { PageDto, PageStatus } from '@tap/shared'
import { type CSSProperties, useEffect, useRef } from 'react'
import type { Palette } from '../../../app/theme'
import {
  ModeTag,
  PageAvatar,
  Tag,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { PAGE_DRAG_TYPE } from './GroupManager'

const STATUS: Record<PageStatus, { tag: string; color: keyof Palette }> = {
  active: { tag: 'TOKEN ỔN', color: 'mint' },
  token_invalid: { tag: 'TOKEN HỎNG', color: 'rose' },
  disabled: { tag: 'ĐÃ TẮT', color: 'muted' },
}

/** Các id nằm giữa hai thẻ (kể cả hai đầu) theo thứ tự đang hiển thị. */
function rangeIds(pages: PageDto[], a: string, b: string): string[] {
  const i = pages.findIndex((x) => x.id === a)
  const j = pages.findIndex((x) => x.id === b)
  if (i < 0 || j < 0) return [b]
  const [lo, hi] = i < j ? [i, j] : [j, i]
  return pages.slice(lo, hi + 1).map((x) => x.id)
}

export function PagesTable({
  pages,
  selectedIds,
  focusId,
  onSelect,
  ruleSummary,
  pendingCounts,
  groupNames,
  busyId,
  onBio,
  onCheck,
  onToggle,
  onRemove,
}: {
  pages: PageDto[]
  selectedIds: string[]
  /** Thẻ chọn gần nhất: mốc cho Shift-click. */
  focusId: string | null
  onSelect: (ids: string[], focusId: string) => void
  ruleSummary: Record<string, string>
  /** undefined = đang tải, null = tải lỗi (hiện "?"). */
  pendingCounts: Record<string, number> | null | undefined
  groupNames: Record<string, string>
  busyId?: string | null
  onBio?: (page: PageDto) => void
  onCheck: (id: string) => void
  onToggle: (page: PageDto) => void
  onRemove?: (page: PageDto) => void
}) {
  const p = usePalette()
  // Kéo chuột qua các thẻ để chọn nhiều: nhớ thẻ bắt đầu và đã kéo hay chưa.
  const drag = useRef<{ start: string } | null>(null)
  const dragged = useRef(false)

  useEffect(() => {
    const end = () => {
      drag.current = null
    }
    window.addEventListener('mouseup', end)
    return () => window.removeEventListener('mouseup', end)
  }, [])

  const smallBtn = (disabled: boolean): CSSProperties => ({
    minHeight: 34,
    padding: '0 12px',
    borderRadius: 10,
    border: `1px solid ${p.inputBorder}`,
    background: 'transparent',
    color: p.text,
    fontFamily: 'inherit',
    fontSize: 13,
    fontWeight: 600,
    cursor: disabled ? 'wait' : 'pointer',
    opacity: disabled ? 0.6 : 1,
  })

  return (
    <section
      aria-label="Danh sách trang"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      {pages.map((page) => {
        const st = STATUS[page.status]
        const color = p[st.color]
        const on = selectedIds.includes(page.id)
        const busy = busyId === page.id
        const pending =
          pendingCounts === undefined
            ? '…'
            : pendingCounts === null
              ? '?'
              : (pendingCounts[page.id] ?? 0)
        const group = page.groupId
          ? (groupNames[page.groupId] ?? 'Nhóm')
          : 'Chưa có nhóm'
        return (
          <div
            key={page.id}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 16,
              padding: '20px 22px 20px 10px',
              borderRadius: 10,
              background: on ? p.sel : p.panel,
              border: `1.5px solid ${on ? p.accent : 'transparent'}`,
              opacity: page.status === 'disabled' ? 0.75 : 1,
            }}
          >
            {/* biome-ignore lint/a11y/noStaticElementInteractions: tay nắm kéo chỉ dành cho chuột; bàn phím dùng menu của nhóm. */}
            <span
              draggable
              title="Kéo vào một nhóm"
              onDragStart={(e) => {
                const ids = on ? selectedIds : [page.id]
                e.dataTransfer.setData(PAGE_DRAG_TYPE, JSON.stringify(ids))
                e.dataTransfer.effectAllowed = 'move'
              }}
              style={{
                flex: 'none',
                alignSelf: 'stretch',
                display: 'flex',
                alignItems: 'center',
                padding: '0 4px',
                color: p.dim,
                fontSize: 18,
                cursor: 'grab',
              }}
            >
              ⠿
            </span>
            <button
              type="button"
              aria-pressed={on}
              aria-label={`Chọn ${page.name}`}
              onMouseDown={(e) => {
                dragged.current = false
                if (e.button === 0 && !e.shiftKey) {
                  drag.current = { start: page.id }
                }
              }}
              onMouseEnter={() => {
                const d = drag.current
                if (!d || d.start === page.id) return
                dragged.current = true
                onSelect(rangeIds(pages, d.start, page.id), d.start)
              }}
              onClick={(e) => {
                if (dragged.current) {
                  dragged.current = false
                  return
                }
                if (e.shiftKey && focusId) {
                  onSelect(rangeIds(pages, focusId, page.id), focusId)
                } else {
                  onSelect([page.id], page.id)
                }
              }}
              style={{
                flex: '1 1 220px',
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                padding: 0,
                border: 0,
                background: 'transparent',
                color: p.text,
                fontFamily: 'inherit',
                textAlign: 'left',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <PageAvatar
                name={page.name}
                pictureUrl={page.pictureUrl}
                size={52}
              />
              <span
                style={{
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <span
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 17, fontWeight: 700 }}>
                    {page.name}
                  </span>
                  <ModeTag mode={page.publishMode} />
                  <Tag color={color} bg={`${color}24`}>
                    {st.tag}
                  </Tag>
                </span>
                <span style={{ fontSize: 13, color: p.muted }}>
                  {ruleSummary[page.id] ?? '…'} · {pending} bài chờ · {group}
                </span>
              </span>
            </button>
            <div
              style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              {onBio && (
                <button
                  type="button"
                  onClick={() => onBio(page)}
                  style={smallBtn(false)}
                >
                  Tiểu sử
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => onCheck(page.id)}
                style={smallBtn(busy)}
              >
                {busy ? 'Đang kiểm tra...' : 'Kiểm tra'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onToggle(page)}
                style={smallBtn(busy)}
              >
                {page.status === 'disabled' ? 'Bật' : 'Tắt'}
              </button>
              {onRemove && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Xóa ${page.name} khỏi ứng dụng`}
                  title="Xóa khỏi ứng dụng"
                  onClick={() => onRemove(page)}
                  style={{ ...smallBtn(busy), color: p.rose }}
                >
                  <DeleteOutlined />
                </button>
              )}
            </div>
          </div>
        )
      })}
    </section>
  )
}
