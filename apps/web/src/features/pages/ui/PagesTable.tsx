import type { PageDto, PageStatus } from '@tap/shared'
import { Avatar, Button } from 'antd'
import { alpha, PALETTE, type Palette } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'

const STATUS: Record<PageStatus, { label: string; color: keyof Palette }> = {
  active: { label: 'Đang hoạt động', color: 'mint' },
  token_invalid: { label: 'Token lỗi', color: 'rose' },
  disabled: { label: 'Đã tắt', color: 'muted' },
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
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
  return (
    <section
      aria-label="Danh sách trang"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      {pages.map((page) => {
        const st = STATUS[page.status]
        const color = p[st.color]
        const on = page.id === selectedId
        return (
          <div
            key={page.id}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 16,
              padding: '18px 22px',
              borderRadius: 10,
              background: p.panel,
              border: `1.5px solid ${on ? p.accent : 'transparent'}`,
            }}
          >
            <Avatar size={52} shape="square" src={page.pictureUrl ?? undefined}>
              {page.name.slice(0, 2).toUpperCase()}
            </Avatar>
            <div style={{ flex: '1 1 180px', minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{page.name}</div>
              <span
                style={{
                  display: 'inline-block',
                  marginTop: 4,
                  padding: '2px 10px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  color,
                  background: alpha(color),
                }}
              >
                {st.label}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button
                shape="round"
                loading={busyId === page.id}
                onClick={() => onCheck(page.id)}
              >
                Kiểm tra
              </Button>
              <Button
                shape="round"
                disabled={busyId === page.id}
                onClick={() => onToggle(page)}
              >
                {page.status === 'disabled' ? 'Bật' : 'Tắt'}
              </Button>
              <Button
                type="primary"
                shape="round"
                onClick={() => onEditSlots(page.id)}
              >
                Khung giờ
              </Button>
            </div>
          </div>
        )
      })}
    </section>
  )
}
