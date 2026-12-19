import type { PagePostMark } from '@tap/shared'
import { useEffect, useRef, useState } from 'react'
import { formatVn } from '../../../shared/lib/time'
import { usePalette } from '../../../shared/ui/atoms/design'
import { dayLabel, fmt } from './charts'

export const KIND_LABEL: Record<PagePostMark['kind'], string> = {
  reel: 'Reel',
  video: 'Video',
  photo: 'Ảnh',
  link: 'Link',
  text: 'Chữ',
}

/** ×3,8 — lượt xem so với bài bình thường của trang. */
export function fmtDist(v: number | null | undefined): string {
  return v == null
    ? '—'
    : `×${v.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`
}

/** Ngày giờ VN (YYYY-MM-DD) của một mốc thời gian. */
export function vnDayOf(iso: string): string {
  return new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10)
}

/** Bề rộng thật của khung, để chữ trên trục giữ đúng cỡ ở mọi màn hình. */
function useWidth(initial: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(initial)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      if (e) setW(Math.max(260, Math.round(e.contentRect.width)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

function linePath(
  vals: (number | null)[],
  x: (i: number) => number,
  y: (v: number) => number,
) {
  const pts = vals
    .map((v, i) => ({ v, i }))
    .filter((p): p is { v: number; i: number } => p.v != null)
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i)},${y(p.v)}`).join('')
  return { d, first: pts[0]?.i, last: pts.at(-1)?.i, count: pts.length }
}

/**
 * Thẻ trang: lượt xem theo ngày (thang đo riêng của trang) + vạch mỗi bài
 * đã đăng bên dưới (cam = tool, xám = đăng tay).
 */
export function CardChart({
  days,
  values,
  posts,
  label,
}: {
  days: string[]
  values: (number | null)[]
  posts: PagePostMark[]
  label: string
}) {
  const p = usePalette()
  const [ref, W] = useWidth(520)
  const H = 100
  const n = days.length
  const max = Math.max(...values.map((v) => v ?? 0), 1)
  const x = (i: number) => (i / Math.max(n - 1, 1)) * (W - 4) + 2
  const y = (v: number) => H - 4 - (v / max) * (H - 18)
  const path = linePath(values, x, y)
  const index = new Map(days.map((d, i) => [d, i]))
  return (
    <div ref={ref}>
      <svg
        viewBox={`0 0 ${W} ${H + 34}`}
        role="img"
        aria-label={label}
        style={{ width: '100%', height: 'auto', display: 'block' }}
      >
        <line x1={0} x2={W} y1={H} y2={H} stroke={p.lineStrong} />
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke={p.rowLine} />
        {path.count > 1 ? (
          <>
            <text x={0} y={11} fontSize={11} fill={p.dim}>
              {fmt(Math.round(max))} / ngày
            </text>
            <path
              d={`${path.d}L${x(path.last ?? 0)},${H}L${x(path.first ?? 0)},${H}Z`}
              fill={p.sky}
              opacity={0.13}
            />
            <path d={path.d} fill="none" stroke={p.sky} strokeWidth={2} />
          </>
        ) : (
          <text
            x={W / 2}
            y={H / 2 - 6}
            textAnchor="middle"
            fontSize={13}
            fill={p.muted}
          >
            Chưa có số liệu lượt xem
          </text>
        )}
        {posts.map((po) => {
          const i = index.get(vnDayOf(po.createdTime))
          if (i == null) return null
          return (
            <rect
              key={po.id}
              x={x(i) - 1.5}
              y={H + 8}
              width={3}
              height={14}
              rx={1.5}
              fill={po.byTool ? p.accentText : p.dim}
            >
              <title>
                {`${po.byTool ? 'Tool' : 'Đăng tay'} · ${formatVn(po.createdTime, 'HH:mm DD/MM')} · ${fmt(po.views)} lượt xem`}
              </title>
            </rect>
          )
        })}
        <text x={0} y={H + 33} fontSize={11} fill={p.dim}>
          {days[0] ? dayLabel(days[0]) : ''}
        </text>
        <text x={W} y={H + 33} fontSize={11} fill={p.dim} textAnchor="end">
          Hôm nay
        </text>
      </svg>
    </div>
  )
}

/**
 * Chi tiết trang: lượt xem theo ngày, mỗi bài là một chấm trên đường. Rê chuột
 * vào một ngày để xem các bài của ngày đó; mặc định chú thích ngày có bài tốt nhất.
 */
export function PostsChart({
  days,
  values,
  posts,
  focusDay,
  label = 'Lượt xem',
  unitLabel = 'lượt xem trang',
  format,
}: {
  days: string[]
  values: (number | null)[]
  posts: PagePostMark[]
  focusDay: string | null
  /** Tên chỉ số đang vẽ (cho trình đọc màn hình). */
  label?: string
  /** Đơn vị sau số trong chú thích ngày. */
  unitLabel?: string
  /** Định dạng số trên trục và chú thích (mặc định: số đếm). */
  format?: (v: number) => string
}) {
  const p = usePalette()
  const [ref, W] = useWidth(1180)
  const [hover, setHover] = useState<number | null>(null)
  const narrow = W < 600
  const H = narrow ? 170 : 240
  const L = narrow ? 36 : 48
  const T = 14
  const n = days.length
  const max = Math.max(...values.map((v) => v ?? 0), 1)
  const step = (W - L) / Math.max(n, 1)
  const x = (i: number) => L + step * i + step / 2
  const y = (v: number) => T + (H - T) * (1 - v / max)
  const path = linePath(values, x, y)
  const byDay = new Map<number, PagePostMark[]>()
  const index = new Map(days.map((d, i) => [d, i]))
  for (const po of posts) {
    const i = index.get(vnDayOf(po.createdTime))
    if (i != null) byDay.set(i, [...(byDay.get(i) ?? []), po])
  }
  const focusIdx = focusDay != null ? (index.get(focusDay) ?? null) : null
  const active = hover ?? focusIdx
  const dayPosts = active != null ? (byDay.get(active) ?? []) : []
  const labelEvery = Math.ceil(n / (narrow ? 4 : 7))
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${H + 28}`}
        role="img"
        aria-label={`${label} theo ngày kèm các bài đã đăng`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - box.left) / box.width) * W
          const i = Math.floor((px - L) / step)
          setHover(i >= 0 && i < n ? i : null)
        }}
      >
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line
              x1={L}
              x2={W}
              y1={y(max * t)}
              y2={y(max * t)}
              stroke={t === 0 ? p.lineStrong : p.rowLine}
            />
            <text
              x={L - 8}
              y={y(max * t) + 4}
              textAnchor="end"
              fontSize={12}
              fill={p.dim}
            >
              {format
                ? format(max * t)
                : Intl.NumberFormat('vi-VN', { notation: 'compact' }).format(
                    Math.round(max * t),
                  )}
            </text>
          </g>
        ))}
        {path.count > 1 ? (
          <>
            <path
              d={`${path.d}L${x(path.last ?? 0)},${y(0)}L${x(path.first ?? 0)},${y(0)}Z`}
              fill={p.sky}
              opacity={0.13}
            />
            <path d={path.d} fill="none" stroke={p.sky} strokeWidth={2} />
          </>
        ) : (
          <text
            x={(W + L) / 2}
            y={H / 2}
            textAnchor="middle"
            fontSize={14}
            fill={p.muted}
          >
            Chưa có dữ liệu {label.toLowerCase()} từ Facebook
          </text>
        )}
        {active != null && (
          <line
            x1={x(active)}
            x2={x(active)}
            y1={T}
            y2={y(0)}
            stroke={p.dim}
            strokeDasharray="3 3"
          />
        )}
        {[...byDay.entries()].map(([i, list]) => {
          const v = values[i] ?? 0
          const tool = list.some((po) => po.byTool)
          return (
            <circle
              key={i}
              cx={x(i)}
              cy={y(v)}
              r={active === i ? 7 : 5}
              fill={tool ? p.accentText : p.dim}
              stroke={p.panel}
              strokeWidth={2}
            />
          )
        })}
        {days.map((d, i) =>
          i % labelEvery === 0 ? (
            <text
              key={d}
              x={x(i)}
              y={H + 22}
              textAnchor="middle"
              fontSize={12}
              fill={p.dim}
            >
              {dayLabel(d)}
            </text>
          ) : null,
        )}
      </svg>
      {active != null && (
        <div
          role="status"
          className={narrow ? 'pd-callout pd-callout-below' : 'pd-callout'}
          style={{
            // Màn hẹp: chú thích nằm dưới biểu đồ thay vì đè lên, để không tràn mép.
            ...(narrow
              ? {}
              : {
                  left: `${(x(active) / W) * 100}%`,
                  transform:
                    x(active) / W < 0.45
                      ? 'translateX(14px)'
                      : 'translateX(calc(-100% - 14px))',
                }),
            background: p.text,
            color: p.bg,
          }}
        >
          <div style={{ fontWeight: 700 }}>
            {dayLabel(days[active] ?? '')} ·{' '}
            {values[active] == null
              ? '—'
              : format
                ? format(values[active] ?? 0)
                : fmt(values[active] ?? null)}{' '}
            {unitLabel}
          </div>
          {dayPosts.length === 0 && (
            <div style={{ opacity: 0.8 }}>Không có bài nào trong ngày</div>
          )}
          {dayPosts.slice(0, 3).map((po) => (
            <div key={po.id} className="pd-callout-post">
              {po.picture ? (
                <img src={po.picture} alt="" />
              ) : (
                <span className="pd-callout-ph" />
              )}
              <div style={{ minWidth: 0 }}>
                <div className="pd-ellipsis">
                  {po.message?.split('\n')[0] || '(không có chữ)'}
                </div>
                <div style={{ opacity: 0.8 }}>
                  {KIND_LABEL[po.kind]} {po.byTool ? 'tool' : 'đăng tay'} ·{' '}
                  {fmt(po.views)} lượt xem · {fmtDist(po.distribution)}
                </div>
              </div>
            </div>
          ))}
          {dayPosts.length > 3 && (
            <div style={{ opacity: 0.8 }}>+{dayPosts.length - 3} bài khác</div>
          )}
        </div>
      )}
    </div>
  )
}

/** Theo dõi mới (cột lên) và bỏ theo dõi (cột xuống) theo ngày. */
export function FollowBars({
  days,
  follows,
  unfollows,
}: {
  days: string[]
  follows: (number | null)[]
  unfollows: (number | null)[]
}) {
  const p = usePalette()
  const [ref, W] = useWidth(560)
  const [hover, setHover] = useState<number | null>(null)
  const n = days.length
  const UP = 110
  const DOWN = 50
  const max = Math.max(
    ...follows.map((v) => v ?? 0),
    ...unfollows.map((v) => v ?? 0),
    1,
  )
  const step = W / Math.max(n, 1)
  const bw = Math.max(Math.min(step * 0.6, 14), 2)
  const has = follows.some((v) => v != null) || unfollows.some((v) => v != null)
  const allZero =
    has && [...follows, ...unfollows].every((v) => v == null || v === 0)
  const h = hover
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${UP + DOWN + 24}`}
        role="img"
        aria-label="Theo dõi mới và bỏ theo dõi theo ngày"
        style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const i = Math.floor(
            (((e.clientX - box.left) / box.width) * W) / step,
          )
          setHover(i >= 0 && i < n ? i : null)
        }}
      >
        <line x1={0} x2={W} y1={UP} y2={UP} stroke={p.lineStrong} />
        {(!has || allZero) && (
          <text
            x={W / 2}
            y={UP / 2}
            textAnchor="middle"
            fontSize={13}
            fill={p.muted}
          >
            {has
              ? 'Không có ai theo dõi hay bỏ theo dõi trong kỳ này'
              : 'Chưa có số liệu người theo dõi'}
          </text>
        )}
        {days.map((d, i) => {
          const up = ((follows[i] ?? 0) / max) * (UP - 8)
          const dn = ((unfollows[i] ?? 0) / max) * (DOWN - 6)
          const cx = step * i + (step - bw) / 2
          return (
            <g key={d} opacity={h == null || h === i ? 1 : 0.45}>
              {up > 0 && (
                <rect
                  x={cx}
                  y={UP - up}
                  width={bw}
                  height={up}
                  rx={2}
                  fill={p.sky}
                />
              )}
              {dn > 0 && (
                <rect
                  x={cx}
                  y={UP + 2}
                  width={bw}
                  height={dn}
                  rx={2}
                  fill={p.accentText}
                />
              )}
            </g>
          )
        })}
        <text x={0} y={UP + DOWN + 20} fontSize={11} fill={p.dim}>
          {days[0] ? dayLabel(days[0]) : ''}
        </text>
        <text
          x={W}
          y={UP + DOWN + 20}
          fontSize={11}
          fill={p.dim}
          textAnchor="end"
        >
          Hôm nay
        </text>
      </svg>
      {h != null && (
        <div
          role="status"
          className="pd-callout"
          style={{
            top: 'auto',
            bottom: 28,
            left: `${((step * h + step / 2) / W) * 100}%`,
            transform:
              h > n / 2 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)',
            background: p.text,
            color: p.bg,
            width: 'auto',
          }}
        >
          <div style={{ fontWeight: 700 }}>{dayLabel(days[h] ?? '')}</div>
          <div>Theo dõi mới: {fmt(follows[h] ?? null)}</div>
          <div>Bỏ theo dõi: {fmt(unfollows[h] ?? null)}</div>
        </div>
      )}
    </div>
  )
}
