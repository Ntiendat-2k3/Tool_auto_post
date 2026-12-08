import type { PageDto, PageStatus } from '@tap/shared'
import type { CSSProperties } from 'react'
import type { Palette } from '../../../app/theme'
import {
  ModeTag,
  PageAvatar,
  Tag,
  usePalette,
} from '../../../shared/ui/atoms/design'

const STATUS: Record<
  PageStatus,
  { label: string; tag: string; color: keyof Palette }
> = {
  active: { label: 'Đang hoạt động', tag: 'TOKEN ỔN', color: 'mint' },
  token_invalid: {
    label: 'Cần nhập lại token',
    tag: 'TOKEN HỎNG',
    color: 'rose',
  },
  disabled: { label: 'Đã tắt, không đăng bài', tag: 'ĐÃ TẮT', color: 'muted' },
}

export function PagesTable({
  pages,
  selectedId,
  busyId,
  onCheck,
  onToggle,
  onEditSlots,
}: {
  pages: PageDto[]
  selectedId: string | null
  busyId?: string | null
  onCheck: (id: string) => void
  onToggle: (page: PageDto) => void
  onEditSlots: (id: string) => void
}) {
  const p = usePalette()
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
        const on = page.id === selectedId
        const busy = busyId === page.id
        return (
          <div
            key={page.id}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 16,
              padding: '20px 22px',
              borderRadius: 10,
              background: on ? p.sel : p.panel,
              border: `1.5px solid ${on ? p.accent : 'transparent'}`,
              opacity: page.status === 'disabled' ? 0.75 : 1,
            }}
          >
            <button
              type="button"
              aria-pressed={on}
              aria-label={`Khung giờ ${page.name}`}
              onClick={() => onEditSlots(page.id)}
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
                <span style={{ fontSize: 17, fontWeight: 700 }}>
                  {page.name}
                </span>
                <span style={{ fontSize: 13, color: p.muted }}>{st.label}</span>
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
              <ModeTag mode={page.publishMode} />
              <Tag color={color} bg={`${color}24`}>
                {st.tag}
              </Tag>
              <button
                type="button"
                disabled={busy}
                onClick={() => onCheck(page.id)}
                style={{ ...smallBtn(busy), marginLeft: 6 }}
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
            </div>
          </div>
        )
      })}
    </section>
  )
}
