import type { PageDto, PlannedTarget } from '@tap/shared'
import dayjs from 'dayjs'
import { formatVn, TZ } from '../../../shared/lib/time'
import { ModeTag, usePalette } from '../../../shared/ui/atoms/design'

export function SchedulePreviewTable({
  targets,
  pages,
  now = new Date(),
}: {
  targets: PlannedTarget[]
  pages: PageDto[]
  now?: Date
}) {
  const p = usePalette()
  const today = dayjs(now).tz(TZ).format('YYYY-MM-DD')
  const when = (iso: string) =>
    formatVn(iso, 'YYYY-MM-DD') === today
      ? `${formatVn(iso, 'HH:mm')} hôm nay`
      : formatVn(iso, 'HH:mm DD/MM')
  return (
    <div>
      {targets.map((t) => {
        const page = pages.find((x) => x.id === t.pageId)
        return (
          <div
            key={t.pageId}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 14,
              padding: '12px 0',
              borderTop: `1px solid ${p.rowLine}`,
            }}
          >
            <span
              style={{
                width: 108,
                flex: 'none',
                fontSize: 15,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {when(t.scheduledAt)}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {page?.name ?? t.pageId}
              </div>
              <div
                style={{
                  marginTop: 3,
                  fontSize: 13,
                  color: p.muted,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                {t.renderedContent}
              </div>
            </div>
            {page && <ModeTag mode={page.publishMode} />}
          </div>
        )
      })}
    </div>
  )
}
