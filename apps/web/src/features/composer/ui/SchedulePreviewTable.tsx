import type { PageDto, PlannedTarget } from '@tap/shared'
import { PALETTE } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'
import { formatVn } from '../../../shared/lib/time'

export function SchedulePreviewTable({
  targets,
  pages,
}: {
  targets: PlannedTarget[]
  pages: PageDto[]
}) {
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
  const nameOf = (id: string) => pages.find((x) => x.id === id)?.name ?? id
  const th = {
    textAlign: 'left' as const,
    padding: '8px 12px 8px 0',
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '.12em',
    textTransform: 'uppercase' as const,
    color: p.dim,
    borderBottom: `1px solid ${p.lineStrong}`,
  }
  const td = {
    padding: '12px 12px 12px 0',
    verticalAlign: 'top' as const,
    borderBottom: `1px solid ${p.rowLine}`,
  }
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={th}>Trang</th>
          <th style={th}>Giờ đăng</th>
          <th style={th}>Nội dung</th>
        </tr>
      </thead>
      <tbody>
        {targets.map((t) => (
          <tr key={t.pageId}>
            <td style={{ ...td, fontWeight: 600 }}>{nameOf(t.pageId)}</td>
            <td style={{ ...td, whiteSpace: 'nowrap' }}>
              {formatVn(t.scheduledAt)}
            </td>
            <td style={{ ...td, whiteSpace: 'pre-wrap' }}>
              {t.renderedContent}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
