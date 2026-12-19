import {
  ALERT_SEVERITIES,
  type AlertDto,
  type AlertSeverity,
} from '@tap/shared'
import { useState } from 'react'
import { alpha, type Palette } from '../../../app/theme'
import { formatVn } from '../../../shared/lib/time'
import {
  panelStyle,
  pillStyle,
  Segmented,
  Tag,
  usePalette,
} from '../../../shared/ui/atoms/design'

export const SEVERITY_LABEL: Record<AlertSeverity, string> = {
  blocking: 'Chặn đứng',
  major: 'Nặng',
  minor: 'Nhắc nhở',
}

const SEVERITY_HINT: Record<AlertSeverity, string> = {
  blocking: 'Không đăng được bài',
  major: 'Có thể hỏng bài sắp tới',
  minor: 'Nên xem khi rảnh',
}

const RANK: Record<AlertSeverity, number> = { blocking: 0, major: 1, minor: 2 }

export function severityColor(p: Palette, s: AlertSeverity): string {
  return s === 'blocking' ? p.rose : s === 'major' ? p.amber : p.sky
}

/** Nặng nhất trước, cùng mức thì mới thấy gần nhất trước. */
export function sortAlerts(list: AlertDto[]): AlertDto[] {
  return [...list].sort(
    (a, b) =>
      RANK[a.severity] - RANK[b.severity] ||
      b.lastSeen.localeCompare(a.lastSeen),
  )
}

type Tab = 'open' | 'history'

function AlertRow({
  a,
  first,
  onGoFix,
  onDismiss,
  dismissing,
}: {
  a: AlertDto
  first: boolean
  onGoFix: (path: string) => void
  onDismiss?: (id: string) => void
  dismissing: boolean
}) {
  const p = usePalette()
  const color = severityColor(p, a.severity)
  const btn = { ...pillStyle(p, 'outline', 38), fontFamily: 'inherit' }
  return (
    <li
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'flex-start',
        gap: 16,
        padding: '20px 0',
        borderTop: first ? 0 : `1px solid ${p.rowLine}`,
      }}
    >
      <span style={{ flex: 'none', width: 104 }}>
        <Tag color={color} bg={alpha(color)}>
          {SEVERITY_LABEL[a.severity].toUpperCase()}
        </Tag>
      </span>
      <div style={{ flex: '1 1 320px', minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.4 }}>
          {a.message}
        </div>
        {a.fixHint && (
          <div
            style={{
              fontSize: 14,
              color: p.text2,
              marginTop: 6,
              lineHeight: 1.55,
            }}
          >
            <span style={{ color: p.muted }}>Cách sửa: </span>
            {a.fixHint}
          </div>
        )}
        <div style={{ fontSize: 12, color: p.dim, marginTop: 8 }}>
          {a.count > 1
            ? `Đang diễn ra từ ${formatVn(a.firstSeen, 'HH:mm DD/MM')} · kiểm tra gần nhất ${formatVn(a.lastSeen, 'HH:mm DD/MM')}`
            : `Phát hiện lúc ${formatVn(a.firstSeen, 'HH:mm DD/MM')}`}
          {a.dismissed && ' · đã ẩn'}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flex: 'none' }}>
        {a.fixPath && (
          <button type="button" onClick={() => onGoFix(a.fixPath)} style={btn}>
            Tới chỗ sửa
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            disabled={dismissing}
            onClick={() => onDismiss(a.id)}
            style={{ ...btn, color: p.muted, opacity: dismissing ? 0.5 : 1 }}
          >
            Ẩn
          </button>
        )}
      </div>
    </li>
  )
}

export function AlertList({
  open,
  history,
  historyError,
  onDismiss,
  onGoFix,
  dismissingId = null,
}: {
  open: AlertDto[]
  /** undefined ⇒ đang tải lịch sử. */
  history?: AlertDto[]
  historyError?: string | null
  onDismiss: (id: string) => void
  onGoFix: (path: string) => void
  dismissingId?: string | null
}) {
  const p = usePalette()
  const [tab, setTab] = useState<Tab>('open')
  const counts = Object.fromEntries(
    ALERT_SEVERITIES.map((s) => [
      s,
      open.filter((a) => a.severity === s).length,
    ]),
  ) as Record<AlertSeverity, number>

  const list = tab === 'open' ? sortAlerts(open) : (history ?? [])
  let empty: string | null = null
  if (tab === 'history' && historyError) empty = historyError
  else if (tab === 'history' && !history) empty = 'Đang tải lịch sử...'
  else if (list.length === 0)
    empty =
      tab === 'open'
        ? 'Không có cảnh báo nào. Mọi thứ đang ổn.'
        : 'Chưa có cảnh báo nào đã qua.'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        {ALERT_SEVERITIES.map((s) => {
          const n = counts[s]
          return (
            <section
              key={s}
              aria-label={SEVERITY_LABEL[s]}
              style={{
                ...panelStyle(p, 26),
                flex: '1 1 200px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: p.muted }}>
                {SEVERITY_LABEL[s]}
              </div>
              <div
                data-testid="count"
                style={{
                  fontSize: 64,
                  fontWeight: 800,
                  letterSpacing: '-0.04em',
                  lineHeight: 1,
                  color: n > 0 ? severityColor(p, s) : p.dim,
                }}
              >
                {n}
              </div>
              <div style={{ fontSize: 13, color: p.muted }}>
                {SEVERITY_HINT[s]}
              </div>
            </section>
          )
        })}
      </div>

      <Segmented<Tab>
        label="Xem cảnh báo"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'open', label: `Đang có · ${open.length}` },
          { value: 'history', label: 'Lịch sử' },
        ]}
      />

      <section
        aria-label={tab === 'open' ? 'Cảnh báo đang có' : 'Lịch sử cảnh báo'}
        style={panelStyle(p, '8px 28px')}
      >
        {empty ? (
          <p
            style={{
              margin: 0,
              padding: '28px 0',
              textAlign: 'center',
              color: p.muted,
              fontSize: 15,
            }}
          >
            {empty}
          </p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {list.map((a, i) => (
              <AlertRow
                key={a.id}
                a={a}
                first={i === 0}
                onGoFix={onGoFix}
                onDismiss={tab === 'open' ? onDismiss : undefined}
                dismissing={dismissingId === a.id}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
