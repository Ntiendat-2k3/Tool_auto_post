import { Link } from '@tanstack/react-router'
import type { OverviewDto, OverviewPage } from '@tap/shared'
import { Alert } from 'antd'
import { type CSSProperties, useState } from 'react'
import { formatVn } from '../../../shared/lib/time'
import { PageAvatar, usePalette } from '../../../shared/ui/atoms/design'
import { fmt } from './charts'
import { CardChart, fmtDist, KIND_LABEL } from './page-charts'
import './overview.css'

type Metric = { value: number | null; previous: number | null }

export function pct(m: Metric): number | null {
  if (m.value == null || m.previous == null || m.previous === 0) return null
  return ((m.value - m.previous) / m.previous) * 100
}

export type Trend = 'up' | 'down' | 'flat' | 'none'
/** Đang lên / đang tụt: lượt xem đổi từ 10% trở lên so với kỳ trước. */
export function trendOf(pg: OverviewPage): Trend {
  const d = pct(pg.views)
  if (d == null) return 'none'
  return d >= 10 ? 'up' : d <= -10 ? 'down' : 'flat'
}

/** Những việc cần xử lý của một trang, nặng trước. */
export function issuesOf(
  pg: OverviewPage,
): { text: string; severe: boolean }[] {
  const out: { text: string; severe: boolean }[] = []
  if (pg.status === 'token_invalid')
    out.push({ text: 'token hỏng, cần nhập lại', severe: true })
  if (pg.failed > 0) out.push({ text: `${pg.failed} bài lỗi`, severe: true })
  if (pg.status === 'active' && pg.emptyDaysAhead >= 3)
    out.push({
      text: `trống lịch ${pg.emptyDaysAhead}/7 ngày tới`,
      severe: false,
    })
  if (pg.syncError && pg.status === 'active')
    out.push({ text: 'chưa lấy được số liệu Facebook', severe: false })
  return out
}

export function useStatusChip(pg: OverviewPage | undefined) {
  const p = usePalette()
  if (!pg) return { text: '', bg: p.chip, fg: p.muted }
  if (pg.status === 'token_invalid')
    return { text: 'Token hỏng', bg: p.warnBg, fg: p.rose }
  if (pg.status === 'disabled')
    return { text: 'Tạm tắt', bg: p.chip, fg: p.muted }
  const t = trendOf(pg)
  if (t === 'up') return { text: '↑ Đang lên', bg: p.chip, fg: p.mint }
  if (t === 'down') return { text: '↓ Đang tụt', bg: p.chip, fg: p.rose }
  if (t === 'flat') return { text: 'Ổn định', bg: p.chip, fg: p.text2 }
  return {
    text: pg.views.value == null ? 'Chưa có số liệu' : 'Chưa đủ để so sánh',
    bg: p.chip,
    fg: p.muted,
  }
}

export function DeltaText({
  m,
  suffix,
  invert,
}: {
  m: Metric
  suffix?: string
  invert?: boolean
}) {
  const p = usePalette()
  const d = pct(m)
  if (d == null)
    return (
      <span style={{ fontSize: 13, color: p.dim }}>
        Chưa đủ dữ liệu để so sánh
      </span>
    )
  const flat = Math.abs(d) < 0.5
  const good = invert ? d < 0 : d > 0
  const shown = `${Math.abs(d).toLocaleString('vi-VN', { maximumFractionDigits: 0 })}%`
  return (
    <span
      style={{
        fontSize: 13,
        fontWeight: 700,
        color: flat ? p.muted : good ? p.mint : p.rose,
      }}
    >
      {flat ? '→ Không đổi' : `${d > 0 ? '↑ Tăng' : '↓ Giảm'} ${shown}`}
      {suffix && !flat ? ` ${suffix}` : ''}
    </span>
  )
}

function scheduleText(pg: OverviewPage, p: ReturnType<typeof usePalette>) {
  if (pg.status === 'token_invalid')
    return { text: 'Không đăng được', color: p.rose }
  if (pg.emptyDaysAhead === 0) return { text: 'Đủ 7/7 ngày', color: p.mint }
  if (pg.emptyDaysAhead >= 7) return { text: 'Trống cả 7 ngày', color: p.rose }
  return { text: `Trống ${pg.emptyDaysAhead}/7 ngày`, color: p.amber }
}

function Mini({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  const p = usePalette()
  return (
    <div className="ov-mini" style={{ background: p.sel }}>
      <div style={{ fontSize: 12, color: p.muted }}>{label}</div>
      <div style={{ fontWeight: 800 }}>{children}</div>
    </div>
  )
}

function PageCard({ pg, data }: { pg: OverviewPage; data: OverviewDto }) {
  const p = usePalette()
  const chip = useStatusChip(pg)
  const sched = scheduleText(pg, p)
  const tools = pg.posts.filter((x) => x.byTool).length
  return (
    <Link
      to="/"
      search={{ trang: pg.id, ky: data.days === 7 ? 7 : undefined }}
      className="ov-card"
      style={{ background: p.panel, color: p.text }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <PageAvatar name={pg.name} pictureUrl={pg.pictureUrl} size={44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            className="ov-ellipsis"
            style={{ fontSize: 18, fontWeight: 800 }}
          >
            {pg.name}
          </div>
          <div style={{ fontSize: 13, color: p.muted }}>
            {fmt(pg.followers)} người theo dõi ·{' '}
            {pg.publishMode === 'tool' ? 'Tool đăng' : 'Hẹn trên Facebook'}
          </div>
        </div>
        <span
          className="ov-chip"
          style={{ background: chip.bg, color: chip.fg }}
        >
          {chip.text}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: p.muted }}>
            Lượt xem {data.days} ngày
          </div>
          <div className="ov-big">{fmt(pg.views.value)}</div>
        </div>
        <DeltaText m={pg.views} suffix="so với kỳ trước" />
      </div>

      <CardChart
        days={data.series.map((d) => d.day)}
        values={pg.viewsSeries}
        posts={pg.posts}
        label={`Lượt xem theo ngày và các bài đã đăng của ${pg.name}`}
      />

      <div className="ov-minis">
        <Mini label="Theo dõi">
          <span style={{ color: p.mint }}>
            +{fmt(pg.newFollows.value ?? 0)}
          </span>
          {' · '}
          <span style={{ color: p.rose }}>−{fmt(pg.unfollows.value ?? 0)}</span>
        </Mini>
        <Mini label="Tương tác">{fmt(pg.engagements.value)}</Mini>
        <Mini label="Bài đã đăng">
          {pg.posts.length}{' '}
          <span style={{ fontWeight: 500, color: p.muted }}>
            ({tools} tool)
          </span>
        </Mini>
        <Mini label="Lịch 7 ngày tới">
          <span style={{ color: sched.color }}>{sched.text}</span>
        </Mini>
      </div>

      <div className="ov-best" style={{ borderTopColor: p.rowLine }}>
        {pg.best?.picture ? (
          <img src={pg.best.picture} alt="" className="ov-best-img" />
        ) : (
          <span className="ov-best-img" style={{ background: p.card2 }} />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: p.dim,
            }}
          >
            BÀI ĂN VIEW NHẤT
          </div>
          {pg.best ? (
            <>
              <div className="ov-ellipsis" style={{ fontWeight: 600 }}>
                {pg.best.message?.split('\n')[0] || '(không có chữ)'}
              </div>
              <div style={{ fontSize: 13, color: p.muted }}>
                {KIND_LABEL[pg.best.kind]} · {fmt(pg.best.views)} lượt xem
                {pg.best.distribution != null &&
                  ` · ${fmtDist(pg.best.distribution)} so với bài thường`}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 13, color: p.muted }}>
              Chưa có bài nào trong {data.days} ngày qua
            </div>
          )}
        </div>
        <span
          style={{ fontWeight: 700, color: p.accentText, whiteSpace: 'nowrap' }}
        >
          Chi tiết ›
        </span>
      </div>
    </Link>
  )
}

type Sort = 'views' | 'growth' | 'issues'

/** Tổng quan: mỗi trang một thẻ với số liệu của riêng nó. */
export function PagesOverview({
  data,
  header,
}: {
  data: OverviewDto
  header: React.ReactNode
}) {
  const p = usePalette()
  const [sort, setSort] = useState<Sort>('views')
  const pages = [...data.pages].sort((a, b) => {
    if (sort === 'growth')
      return (pct(b.views) ?? -1e9) - (pct(a.views) ?? -1e9)
    if (sort === 'issues') {
      const score = (x: OverviewPage) =>
        issuesOf(x).reduce((s, i) => s + (i.severe ? 10 : 1), 0)
      return score(b) - score(a)
    }
    return (b.views.value ?? -1) - (a.views.value ?? -1)
  })
  const issues = data.pages.flatMap((pg) =>
    issuesOf(pg).map((i) => ({ ...i, pg })),
  )
  const pill = (on: boolean): CSSProperties => ({
    border: `1px solid ${on ? p.text : p.lineStrong}`,
    background: on ? p.text : 'transparent',
    color: on ? p.bg : p.text,
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {header}

      {issues.length > 0 && (
        <section
          aria-label="Cần xử lý"
          className="ov-issues"
          style={{ background: p.warnBg, borderColor: p.warnBorder }}
        >
          <b style={{ color: p.warnText }}>Cần xử lý</b>
          {issues.map((i) => (
            <Link
              key={`${i.pg.id}-${i.text}`}
              to="/"
              search={{ trang: i.pg.id }}
              style={{ color: i.severe ? p.rose : p.amber, fontWeight: 600 }}
            >
              {i.pg.name} · {i.text}
            </Link>
          ))}
        </section>
      )}

      <div className="ov-sortbar">
        <div style={{ fontSize: 14, color: p.muted }}>
          Mỗi thẻ là một trang, biểu đồ theo thang đo riêng của trang đó. Vạch
          dưới biểu đồ: <b style={{ color: p.accentText }}>cam = bài tool</b>,{' '}
          <b style={{ color: p.dim }}>xám = đăng tay</b>.
        </div>
        <div className="ov-sort">
          <span style={{ color: p.muted }}>Sắp theo</span>
          {(
            [
              ['views', 'Lượt xem'],
              ['growth', 'Tăng trưởng'],
              ['issues', 'Cần xử lý'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={sort === k}
              onClick={() => setSort(k)}
              className="ov-pill"
              style={pill(sort === k)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {data.pages.length === 0 ? (
        <Alert
          type="info"
          showIcon
          title="Chưa có trang nào. Vào Fanpage → + Thêm trang để bắt đầu."
        />
      ) : (
        <div className="ov-grid">
          {pages.map((pg) => (
            <PageCard key={pg.id} pg={pg} data={data} />
          ))}
        </div>
      )}
      {data.lastSyncAt && (
        <div style={{ fontSize: 12, color: p.dim }}>
          Số liệu Facebook đồng bộ lúc{' '}
          {formatVn(data.lastSyncAt, 'HH:mm DD/MM')}, tự cập nhật 3 giờ/lần.
        </div>
      )}
    </div>
  )
}
