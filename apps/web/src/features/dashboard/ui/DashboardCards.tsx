import { Link } from '@tanstack/react-router'
import type { PageDto, TargetDto } from '@tap/shared'
import dayjs from 'dayjs'
import { alpha, PALETTE, STATUS_COLOR } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'
import { formatVn, TZ } from '../../../shared/lib/time'
import { TargetStatusBadge } from '../../../shared/ui/molecules/TargetStatusBadge'
import { STATUS_LABEL } from '../../queue/target-actions'
import type { Dashboard } from '../dashboard.api'

const DAY = 'YYYY-MM-DD'

function minutesOfDay(iso: string): number {
  const d = dayjs(iso).tz(TZ)
  return d.hour() * 60 + d.minute()
}

export function DashboardCards({
  data,
  pages,
  now = new Date(),
}: {
  data: Dashboard
  pages: PageDto[]
  now?: Date
}) {
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
  const today = dayjs(now).tz(TZ).format(DAY)
  const todays = data.upcoming24h.filter(
    (t) => formatVn(t.scheduledAt, DAY) === today,
  )
  const nowPct = (minutesOfDay(now.toISOString()) / 1440) * 100
  const invalid = new Set(data.invalidPages.map((x) => x.id))

  const label = {
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '.12em',
    textTransform: 'uppercase' as const,
    color: p.dim,
  }
  const card = {
    boxSizing: 'border-box' as const,
    padding: 28,
    borderRadius: 10,
    background: p.panel,
  }

  const place = (t: TargetDto) => (
    <div
      key={t.id}
      style={{
        display: 'flex',
        gap: 14,
        alignItems: 'baseline',
        padding: '10px 0',
        borderBottom: `1px solid ${p.rowLine}`,
      }}
    >
      <strong style={{ minWidth: 48 }}>
        {formatVn(t.scheduledAt, 'HH:mm')}
      </strong>
      <span style={{ flex: 1, minWidth: 0 }}>{t.pageName}</span>
      <TargetStatusBadge status={t.status} label={STATUS_LABEL[t.status]} />
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <h1
        style={{
          margin: 0,
          fontSize: 48,
          lineHeight: 1.05,
          letterSpacing: '-0.04em',
          fontWeight: 800,
        }}
      >
        Hôm nay còn {todays.length} bài chờ lên sóng
        <span style={{ color: p.accentText }}>.</span>
      </h1>

      {data.failedCount > 0 && (
        <Link
          to="/hang-doi"
          style={{ color: p.rose, fontWeight: 600, textDecoration: 'none' }}
        >
          {data.failedCount} bài đăng lỗi, xem trong Hàng đợi
        </Link>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
        <section aria-label="24 giờ tới" style={{ ...card, flex: '3 1 420px' }}>
          <div style={label}>24 giờ tới</div>
          {data.upcoming24h.length === 0 ? (
            <div style={{ color: p.muted, marginTop: 12 }}>
              Không có bài nào trong 24 giờ tới.
            </div>
          ) : (
            <div style={{ marginTop: 8 }}>
              {data.upcoming24h.map((t) => (
                <div
                  key={t.id}
                  style={{
                    display: 'flex',
                    gap: 14,
                    alignItems: 'baseline',
                    padding: '10px 0',
                    borderBottom: `1px solid ${p.rowLine}`,
                  }}
                >
                  <strong style={{ minWidth: 112 }}>
                    {formatVn(t.scheduledAt, 'DD/MM HH:mm')}
                  </strong>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong>{t.pageName}</strong>
                    <span style={{ color: p.muted }}>
                      {' '}
                      {t.renderedContent.slice(0, 80)}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Fanpage" style={{ ...card, flex: '2 1 320px' }}>
          <div style={label}>Fanpage</div>
          <div style={{ marginTop: 8 }}>
            {pages.map((pg) => {
              const bad = invalid.has(pg.id)
              return (
                <div
                  key={pg.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '10px 0',
                    borderBottom: `1px solid ${p.rowLine}`,
                    color: bad ? p.rose : p.text,
                    fontWeight: bad ? 700 : 500,
                  }}
                >
                  <span>{pg.name}</span>
                  {bad && (
                    <span
                      style={{
                        padding: '2px 10px',
                        borderRadius: 999,
                        fontSize: 12,
                        background: alpha(p.rose),
                      }}
                    >
                      Token hết hạn
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      </div>

      <section aria-label="Hôm nay" style={card}>
        <div style={label}>Hôm nay</div>
        <div
          style={{
            position: 'relative',
            height: 56,
            margin: '36px 0 8px',
            borderTop: `2px solid ${p.lineStrong}`,
          }}
        >
          {todays.map((t) => (
            <span
              key={t.id}
              title={`${formatVn(t.scheduledAt, 'HH:mm')} ${t.pageName}`}
              style={{
                position: 'absolute',
                top: -7,
                left: `${(minutesOfDay(t.scheduledAt) / 1440) * 100}%`,
                width: 12,
                height: 12,
                marginLeft: -6,
                borderRadius: 6,
                background: p[STATUS_COLOR[t.status]],
              }}
            />
          ))}
          <div
            data-testid="now-marker"
            style={{
              position: 'absolute',
              top: -28,
              bottom: 0,
              left: `${nowPct}%`,
              borderLeft: `2px solid ${p.accent}`,
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: 0,
                left: 6,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '.08em',
                color: p.accentText,
                whiteSpace: 'nowrap',
              }}
            >
              BÂY GIỜ
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 18,
              fontSize: 12,
              color: p.dim,
            }}
          >
            {['00', '06', '12', '18', '24'].map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
        </div>
        <div style={{ marginTop: 24 }}>{todays.map(place)}</div>
      </section>
    </div>
  )
}
