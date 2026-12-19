import { InfoCircleOutlined } from '@ant-design/icons'
import { type OverviewPage, PAGE_RANGES } from '@tap/shared'
import { Select, Switch, Tooltip } from 'antd'
import { useState } from 'react'
import { usePalette } from '../../../shared/ui/atoms/design'
import { fmt, fmtDuration } from './charts'
import { PostsChart, vnDayOf } from './page-charts'

type Key = 'views' | 'views3s' | 'views30s' | 'viewTime'

/** "1:13", "1:02:05": gọn cho trục biểu đồ. */
function clock(ms: number): string {
  const s = Math.round(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

const dm = (day: string) =>
  `${Number(day.slice(8, 10))} Tháng ${Number(day.slice(5, 7))}`

export const periodLabel = (n: number) =>
  n === 1 ? 'Hôm nay' : `${n} ngày qua`

/** % so với kỳ trước như app Facebook: "↑ 61%", "↓ 20%", "– 0%", "mới". */
export function deltaOf(
  value: number | null,
  previous: number | null,
): { text: string; tone: 'up' | 'down' | 'flat' } | null {
  if (value == null || previous == null) return null
  if (previous === 0)
    return value > 0
      ? { text: 'mới', tone: 'up' }
      : { text: '– 0%', tone: 'flat' }
  const pct = Math.round(((value - previous) / previous) * 100)
  if (pct > 0) return { text: `↑ ${pct}%`, tone: 'up' }
  if (pct < 0) return { text: `↓ ${Math.abs(pct)}%`, tone: 'down' }
  return { text: '– 0%', tone: 'flat' }
}

/** Khung "Lượt xem" như Thông tin chi tiết của Facebook: chọn kỳ, 4 thẻ, biểu đồ theo thẻ đang chọn. */
export function ViewsPanel({
  pg,
  days,
  period,
  onPeriod,
}: {
  pg: OverviewPage
  days: string[]
  period: number
  onPeriod: (n: number) => void
}) {
  const p = usePalette()
  const [key, setKey] = useState<Key>('views')
  const [showPosts, setShowPosts] = useState(true)
  const cards: {
    key: Key
    label: string
    hint: string
    m: OverviewPage['views']
    series: (number | null)[]
    show: (v: number | null) => string
    axis?: (v: number) => string
    unit: string
  }[] = [
    {
      key: 'views',
      label: 'Lượt xem',
      hint: 'Số lần nội dung của trang hiện trên màn hình người xem (page_media_view).',
      m: pg.views,
      series: pg.viewsSeries,
      show: fmt,
      unit: 'lượt xem',
    },
    {
      key: 'views3s',
      label: 'Lượt xem trong tối thiểu 3 giây',
      hint: 'Số lần video của trang được xem từ 3 giây trở lên (page_video_views).',
      m: pg.views3s,
      series: pg.views3sSeries,
      show: fmt,
      unit: 'lượt xem ≥3 giây',
    },
    {
      key: 'views30s',
      label: 'Lượt xem hết hoặc tối thiểu 30 giây',
      hint: 'Số lần video được xem hết, hoặc từ 30 giây trở lên với video dài (page_video_complete_views_30s). App Facebook hiện "tối thiểu 1 phút" nhưng API không cung cấp số đó cho cả trang.',
      m: pg.views30s,
      series: pg.views30sSeries,
      show: fmt,
      unit: 'lượt xem hết/≥30 giây',
    },
    {
      key: 'viewTime',
      label: 'Thời gian xem',
      hint: 'Tổng thời gian mọi người xem video của trang (page_video_view_time).',
      m: pg.viewTimeMs,
      series: pg.viewTimeSeries,
      show: (v) => (v == null ? '—' : fmtDuration(v)),
      axis: clock,
      unit: 'thời gian xem',
    },
  ]
  const active = cards.find((c) => c.key === key) ?? cards[0]
  const first = days[0]
  const last = days.at(-1)
  const range =
    first && last
      ? period === 1
        ? dm(last)
        : `${dm(first)} - ${dm(last)}`
      : ''
  const tone = { up: p.mint, down: p.rose, flat: p.muted }

  return (
    <section className="pd-panel" style={{ background: p.panel }}>
      <div className="ov-sortbar">
        <h2 className="pd-h2">Lượt xem</h2>
        <div
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <Select
            aria-label="Kỳ"
            value={period}
            onChange={onPeriod}
            style={{ minWidth: 150 }}
            options={PAGE_RANGES.map((n) => ({
              value: n,
              label: periodLabel(n),
            }))}
          />
          <span style={{ fontWeight: 600 }}>{range}</span>
          {period === 1 && (
            <Tooltip title="Facebook chốt số của một ngày vào khoảng 15h giờ Việt Nam; trước giờ đó số của hôm nay chưa có.">
              <InfoCircleOutlined
                aria-label="Về số liệu hôm nay"
                style={{ color: p.muted }}
              />
            </Tooltip>
          )}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gap: 12,
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
        }}
      >
        {cards.map((c) => {
          const on = c.key === active?.key
          const d = deltaOf(c.m.value, c.m.previous)
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={on}
              onClick={() => setKey(c.key)}
              style={{
                textAlign: 'left',
                background: p.card2,
                color: p.text,
                borderRadius: 12,
                padding: '14px 16px',
                minHeight: 76,
                cursor: 'pointer',
                border: `2px solid ${on ? p.sky : p.rowLine}`,
                font: 'inherit',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'baseline',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: 20, fontWeight: 800 }}>
                  {c.m.value == null ? 'Chưa có dữ liệu' : c.show(c.m.value)}
                </span>
                {d && (
                  <span style={{ fontWeight: 700, color: tone[d.tone] }}>
                    {d.text}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 13, color: p.muted, marginTop: 4 }}>
                {c.label}{' '}
                <Tooltip title={c.hint}>
                  <InfoCircleOutlined style={{ fontSize: 11, opacity: 0.7 }} />
                </Tooltip>
              </div>
            </button>
          )
        })}
      </div>

      {active && (
        <PostsChart
          days={days}
          values={active.series}
          posts={showPosts ? pg.posts : []}
          focusDay={pg.best ? vnDayOf(pg.best.createdTime) : null}
          label={active.label}
          unitLabel={active.unit}
          format={active.axis}
        />
      )}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 16,
          alignItems: 'center',
          justifyContent: 'flex-end',
          fontSize: 13,
          color: p.muted,
        }}
      >
        {showPosts && (
          <span>
            Chấm = ngày có bài ·{' '}
            <b style={{ color: p.accentText }}>cam: tool</b> ·{' '}
            <b style={{ color: p.dim }}>xám: đăng tay</b> · rê chuột để xem bài
          </span>
        )}
        <span
          style={{
            display: 'inline-flex',
            gap: 10,
            alignItems: 'center',
            color: p.text,
            fontSize: 14,
          }}
        >
          Hoạt động đăng
          <Switch
            aria-label="Hoạt động đăng"
            checked={showPosts}
            onChange={setShowPosts}
          />
        </span>
      </div>
    </section>
  )
}
