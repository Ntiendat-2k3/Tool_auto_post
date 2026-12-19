import { Link } from '@tanstack/react-router'
import type { ContentPost, OverviewDto, OverviewPage } from '@tap/shared'
import { useState } from 'react'
import { formatVn } from '../../../shared/lib/time'
import { PageAvatar, usePalette } from '../../../shared/ui/atoms/design'
import { useContent } from '../overview.api'
import { ContentModal } from './ContentModal'
import { fmt, fmtDuration } from './charts'
import { DeltaText, useStatusChip } from './PagesOverview'
import {
  FollowBars,
  fmtDist,
  KIND_LABEL,
  PostsChart,
  vnDayOf,
} from './page-charts'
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

/** Gợi ý từ trung vị theo loại: loại nào ăn view gấp bao nhiêu lần loại kế tiếp. */
function kindTip(kinds: OverviewPage['kinds']): string | null {
  const [a, b] = kinds
  if (!a || !b || b.median <= 0 || a.count < 2 || b.count < 2) return null
  const r = a.median / b.median
  if (r < 1.5) return null
  return `${KIND_LABEL[a.kind]} ăn view gấp ~${r.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} lần ${KIND_LABEL[b.kind].toLowerCase()} trên trang này.`
}

function PostsTable({
  rows,
  loading,
}: {
  rows: ContentPost[]
  loading: boolean
}) {
  const p = usePalette()
  if (loading) return <div style={{ color: p.muted }}>Đang tải…</div>
  if (rows.length === 0)
    return (
      <div style={{ color: p.muted }}>Chưa có bài nào trong khoảng này.</div>
    )
  const pctText = (r: ContentPost) => {
    const last = r.retention?.at(-1)
    return last == null ? '—' : `${Math.round(last * 100)}%`
  }
  return (
    <div className="ov-scroll">
      <table className="pd-table">
        <thead>
          <tr>
            <th scope="col" style={{ width: '34%' }}>
              Bài viết
            </th>
            <th scope="col" style={{ width: '8%' }}>
              Loại
            </th>
            <th scope="col" className="num" style={{ width: '10%' }}>
              Lượt xem
            </th>
            <th scope="col" className="num" style={{ width: '10%' }}>
              Người xem
            </th>
            <th scope="col" className="num" style={{ width: '10%' }}>
              Tương tác
            </th>
            <th scope="col" className="num" style={{ width: '10%' }}>
              Phân phối
            </th>
            <th scope="col" className="num" style={{ width: '9%' }}>
              Xem TB
            </th>
            <th scope="col" className="num" style={{ width: '9%' }}>
              Xem tới cuối
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const d = r.distribution
            return (
              <tr key={r.id}>
                <th scope="row">
                  <div className="pd-post">
                    {r.picture ? (
                      <img src={r.picture} alt="" />
                    ) : (
                      <span style={{ background: p.card2 }} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div className="ov-ellipsis" style={{ fontWeight: 600 }}>
                        {r.permalink ? (
                          <a
                            href={r.permalink}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: p.text }}
                          >
                            {r.message?.split('\n')[0] || '(không có chữ)'}
                          </a>
                        ) : (
                          r.message?.split('\n')[0] || '(không có chữ)'
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: p.muted }}>
                        {r.byTool ? 'Tool' : 'Đăng tay'} ·{' '}
                        {formatVn(r.createdTime, 'HH:mm DD/MM')}
                      </div>
                    </div>
                  </div>
                </th>
                <td>{KIND_LABEL[r.kind]}</td>
                <td className="num" style={{ fontWeight: 700 }}>
                  {fmt(r.views)}
                </td>
                <td className="num">{fmt(r.viewers)}</td>
                <td className="num">
                  {fmt(r.reactions + r.comments + r.shares)}
                </td>
                <td
                  className="num"
                  style={{
                    fontWeight: 700,
                    color:
                      d == null
                        ? p.text
                        : d >= 1.2
                          ? p.mint
                          : d <= 0.8
                            ? p.rose
                            : p.text,
                  }}
                >
                  {d != null && d >= 1.2
                    ? '↑ '
                    : d != null && d <= 0.8
                      ? '↓ '
                      : ''}
                  {fmtDist(d)}
                </td>
                <td className="num">{fmtDuration(r.avgWatchMs)}</td>
                <td className="num">{pctText(r)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Chi tiết một trang: số liệu, bài, người theo dõi và lịch của riêng trang đó. */
export function PageDetail({
  data,
  pageId,
  toolbar,
}: {
  data: OverviewDto
  pageId: string
  toolbar: React.ReactNode
}) {
  const p = usePalette()
  const pg = data.pages.find((x) => x.id === pageId) ?? data.pages[0]
  const content = useContent(data.days, pg?.id ?? null, Boolean(pg))
  const [fullOpen, setFullOpen] = useState(false)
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
  const topRows = [...(content.data?.posts ?? [])]
    .sort((a, b) => (b.views ?? -1) - (a.views ?? -1))
    .slice(0, 6)
  const tip = kindTip(pg.kinds)
  const maxMedian = Math.max(...pg.kinds.map((k) => k.median), 1)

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
              search={{ trang: x.id, ky: data.days === 7 ? 7 : undefined }}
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
          label={`Lượt xem · ${data.days} ngày`}
          value={fmt(pg.views.value)}
          sub={<DeltaText m={pg.views} suffix="so với kỳ trước" />}
        />
        <Kpi
          label={`Người xem · ${data.days} ngày`}
          value={fmt(pg.reach.value)}
          sub={<DeltaText m={pg.reach} suffix="so với kỳ trước" />}
        />
        <Kpi
          label={`Tương tác · ${data.days} ngày`}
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
          label={`Bài đã đăng · ${data.days} ngày`}
          value={String(pg.posts.length)}
          sub={
            <span style={{ fontSize: 13, color: p.muted }}>
              {tools} tool · {pg.posts.length - tools} đăng tay
            </span>
          }
        />
      </div>

      <Panel
        title="Lượt xem theo ngày · từng bài đăng"
        aside={
          <div style={{ fontSize: 13, color: p.muted }}>
            Chấm = ngày có bài ·{' '}
            <b style={{ color: p.accentText }}>cam: tool</b> ·{' '}
            <b style={{ color: p.dim }}>xám: đăng tay</b> · rê chuột để xem bài
          </div>
        }
      >
        <PostsChart
          days={days}
          values={pg.viewsSeries}
          posts={pg.posts}
          focusDay={pg.best ? vnDayOf(pg.best.createdTime) : null}
        />
      </Panel>

      <div className="pd-two">
        <Panel title="Người theo dõi">
          <div style={{ fontSize: 13, color: p.muted }}>
            Cột lên: <b style={{ color: p.sky }}>theo dõi mới</b> · cột xuống:{' '}
            <b style={{ color: p.accentText }}>bỏ theo dõi</b> · thực trong kỳ:{' '}
            <b style={{ color: p.text }}>
              {net == null ? '—' : `${net > 0 ? '+' : ''}${fmt(net)}`}
            </b>
          </div>
          <FollowBars
            days={days}
            follows={pg.followsSeries}
            unfollows={pg.unfollowsSeries}
          />
        </Panel>
        <Panel title="Loại bài nào ăn view">
          <div style={{ fontSize: 13, color: p.muted }}>
            Trung vị lượt xem mỗi bài, 30 ngày
          </div>
          {pg.kinds.length === 0 && (
            <div style={{ color: p.muted }}>Chưa có số liệu bài.</div>
          )}
          {pg.kinds.map((k) => (
            <div key={k.kind} className="pd-kind">
              <b>{KIND_LABEL[k.kind]}</b>
              <div className="pd-kind-track" style={{ background: p.sel }}>
                <div
                  style={{
                    width: `${(k.median / maxMedian) * 100}%`,
                    background: p.sky,
                  }}
                />
              </div>
              <div style={{ fontSize: 14, textAlign: 'right' }}>
                <b>{fmt(Math.round(k.median))}</b>{' '}
                <span style={{ color: p.muted }}>· {k.count} bài</span>
              </div>
            </div>
          ))}
          {tip && (
            <div
              className="pd-tip"
              style={{ background: p.sel, color: p.text2 }}
            >
              {tip}
            </div>
          )}
        </Panel>
      </div>

      <Panel
        title={`Bài của trang · ${data.days} ngày`}
        aside={
          <button
            type="button"
            className="ov-linkbtn"
            style={{ color: p.accentText }}
            onClick={() => setFullOpen(true)}
          >
            Mở bảng đầy đủ (lọc, sắp xếp, xuất CSV) ›
          </button>
        }
      >
        <PostsTable rows={topRows} loading={content.isLoading} />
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

      <ContentModal
        open={fullOpen}
        pageId={pg.id}
        days={data.days}
        pages={data.pages}
        onClose={() => setFullOpen(false)}
      />
    </div>
  )
}
