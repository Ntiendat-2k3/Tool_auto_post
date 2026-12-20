import { Link } from '@tanstack/react-router'
import type { OverviewDto } from '@tap/shared'
import { formatVn } from '../../../shared/lib/time'
import { PageAvatar, usePalette } from '../../../shared/ui/atoms/design'
import { useContent } from '../overview.api'
import { ContentTable } from './ContentTable'
import { fmt } from './charts'
import { InsightCards } from './InsightCards'
import { DeltaText, useStatusChip } from './PagesOverview'
import { vnDayOf } from './page-charts'
import { periodLabel, ViewsPanel } from './ViewsPanel'
import './overview.css'

const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']

function Kpi({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub: React.ReactNode
}) {
  const p = usePalette()
  return (
    <div className="pd-kpi" style={{ background: p.panel }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: p.muted }}>
        {label}
      </div>
      <div className="ov-big" style={{ fontSize: 30 }}>
        {value}
      </div>
      <div>{sub}</div>
    </div>
  )
}

function Panel({
  title,
  aside,
  children,
}: {
  title: string
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  const p = usePalette()
  return (
    <section className="pd-panel" style={{ background: p.panel }}>
      <div className="ov-sortbar">
        <h2 className="pd-h2">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

/** Chi tiết một trang: số liệu, bài, người theo dõi và lịch của riêng trang đó. */
export function PageDetail({
  data,
  pageId,
  toolbar,
  onPeriod,
  period: chosen,
  pending = false,
}: {
  data: OverviewDto
  pageId: string
  toolbar: React.ReactNode
  /** Đổi kỳ (1, 7, 14, 28, 30, 60 ngày). */
  onPeriod: (days: number) => void
  /** Kỳ vừa chọn (số liệu của nó có thể đang tải). */
  period?: number
  /** Đang tải kỳ mới: vẫn hiện số kỳ cũ, làm mờ nhẹ, không chớp trang. */
  pending?: boolean
}) {
  const p = usePalette()
  const pg = data.pages.find((x) => x.id === pageId) ?? data.pages[0]
  const content = useContent(data.days, pg?.id ?? null, Boolean(pg))
  const chip = useStatusChip(pg)
  if (!pg)
    return (
      <div style={{ color: p.muted }}>
        Không tìm thấy trang. <Link to="/">Quay lại tất cả trang</Link>
      </div>
    )
  const days = data.series.map((d) => d.day)
  const net =
    pg.newFollows.value != null
      ? pg.newFollows.value - (pg.unfollows.value ?? 0)
      : null
  const tools = pg.posts.filter((x) => x.byTool).length
  const posts = content.data?.posts ?? []
  const period = periodLabel(data.days).toLowerCase()

  const today = vnDayOf(new Date().toISOString())
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.parse(`${today}T00:00:00Z`) + (i + 1) * 86_400_000)
    const key = d.toISOString().slice(0, 10)
    const times = pg.upcoming
      .filter((t) => vnDayOf(t) === key)
      .map((t) => formatVn(t, 'HH:mm'))
    return {
      key,
      label: `${WEEKDAY[d.getUTCDay()]} ${key.slice(8, 10)}/${key.slice(5, 7)}`,
      times,
    }
  })
  const broken = pg.status === 'token_invalid'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <nav aria-label="Chọn trang" className="pd-tabs">
        <Link
          to="/"
          search={{ ky: data.days === 7 ? 7 : undefined }}
          style={{ fontWeight: 700, color: p.accentText }}
        >
          ‹ Tất cả trang
        </Link>
        {data.pages.map((x) => {
          const on = x.id === pg.id
          return (
            <Link
              key={x.id}
              to="/"
              search={{
                trang: x.id,
                ky: data.days === 30 ? undefined : data.days,
              }}
              aria-current={on ? 'page' : undefined}
              className="pd-tab"
              style={{
                background: on ? p.text : p.panel,
                color: on ? p.bg : p.text,
                borderColor: on ? p.text : p.lineStrong,
              }}
            >
              <PageAvatar name={x.name} pictureUrl={x.pictureUrl} size={30} />
              {x.name}
              {x.status === 'token_invalid' && (
                <span style={{ fontSize: 12, color: on ? '#F5B5B5' : p.rose }}>
                  ● lỗi
                </span>
              )}
            </Link>
          )
        })}
        <div style={{ marginLeft: 'auto' }}>{toolbar}</div>
      </nav>

      <section className="pd-head" style={{ background: p.panel }}>
        <PageAvatar name={pg.name} pictureUrl={pg.pictureUrl} size={64} />
        <div style={{ flex: '1 1 300px', minWidth: 0 }}>
          <h1 className="pd-h1">{pg.name}</h1>
          <div style={{ fontSize: 14, color: p.muted, marginTop: 4 }}>
            {fmt(pg.followers)} người theo dõi ·{' '}
            {pg.publishMode === 'tool' ? 'Tool đăng' : 'Hẹn trên Facebook'} ·{' '}
            <span style={{ color: chip.fg, fontWeight: 700 }}>{chip.text}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <a
            href={`https://www.facebook.com/${pg.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="ov-pill pd-btn"
            style={{ border: `1px solid ${p.lineStrong}`, color: p.text }}
          >
            Mở trên Facebook
          </a>
          <Link
            to="/soan-bai"
            className="ov-pill pd-btn"
            style={{ background: p.accent, color: p.onAccent, border: 0 }}
          >
            + Soạn bài
          </Link>
        </div>
      </section>

      <div className="pd-kpis">
        <Kpi
          label={`Lượt xem · ${period}`}
          value={fmt(pg.views.value)}
          sub={<DeltaText m={pg.views} suffix="so với kỳ trước" />}
        />
        <Kpi
          label={`Người xem · ${period}`}
          value={fmt(pg.reach.value)}
          sub={<DeltaText m={pg.reach} suffix="so với kỳ trước" />}
        />
        <Kpi
          label={`Tương tác · ${period}`}
          value={fmt(pg.engagements.value)}
          sub={<DeltaText m={pg.engagements} suffix="so với kỳ trước" />}
        />
        <Kpi
          label="Người theo dõi thực"
          value={net == null ? '—' : `${net > 0 ? '+' : ''}${fmt(net)}`}
          sub={
            <span style={{ fontSize: 13, color: p.muted }}>
              {fmt(pg.newFollows.value ?? 0)} mới ·{' '}
              {fmt(pg.unfollows.value ?? 0)} bỏ theo dõi
            </span>
          }
        />
        <Kpi
          label={`Bài đã đăng · ${period}`}
          value={String(pg.posts.length)}
          sub={
            <span style={{ fontSize: 13, color: p.muted }}>
              {tools} tool · {pg.posts.length - tools} đăng tay
            </span>
          }
        />
      </div>

      <div
        style={{
          display: 'grid',
          gap: 18,
          opacity: pending ? 0.55 : 1,
          transition: 'opacity 150ms',
        }}
        aria-busy={pending}
      >
        <ViewsPanel
          pg={pg}
          days={days}
          period={chosen ?? data.days}
          onPeriod={onPeriod}
        />
        <InsightCards pg={pg} posts={posts} />
      </div>

      <Panel
        title={`Bài của trang · ${period}`}
        aside={
          <div style={{ fontSize: 13, color: p.muted }}>
            Số liệu trọn đời của từng bài · bấm dòng để xem chi tiết bài
          </div>
        }
      >
        <ContentTable
          rows={posts}
          loading={content.isLoading}
          days={data.days}
          fileName={`noi-dung-${pg.id}`}
        />
      </Panel>

      <Panel
        title="Lịch 7 ngày tới"
        aside={
          <div style={{ fontSize: 14, color: broken ? p.rose : p.muted }}>
            {broken
              ? `${pg.queued} bài kẹt vì token hỏng`
              : `${pg.queued} bài chờ · ${pg.failed} lỗi`}
          </div>
        }
      >
        <div className="pd-week">
          {week.map((d) => {
            const empty = d.times.length === 0
            return (
              <div
                key={d.key}
                className="pd-day"
                style={{
                  background: empty ? 'transparent' : p.sel,
                  borderColor: empty ? p.lineStrong : p.sel,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: p.muted }}>
                  {d.label}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    marginTop: 6,
                    color: broken ? p.rose : empty ? p.amber : p.text,
                  }}
                >
                  {broken
                    ? 'Kẹt: token hỏng'
                    : empty
                      ? 'Trống'
                      : [...new Set(d.times)].map((t) => (
                          <div key={t}>{t}</div>
                        ))}
                </div>
              </div>
            )
          })}
        </div>
      </Panel>
    </div>
  )
}
