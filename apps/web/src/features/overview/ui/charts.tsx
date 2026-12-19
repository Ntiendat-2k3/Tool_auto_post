import type { OverviewDay } from '@tap/shared'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { usePalette } from '../../../shared/ui/atoms/design'

export const fmt = (n: number | null | undefined) =>
  n == null ? '—' : n.toLocaleString('vi-VN')

export function dayLabel(day: string) {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`
}

/** Đường nhỏ không trục, cho thẻ số liệu và bảng trang. Một chuỗi, một màu. */
export function Sparkline({
  values,
  color,
  width = 120,
  height = 32,
  label,
}: {
  values: (number | null)[]
  color: string
  width?: number
  height?: number
  label: string
}) {
  const pts = values.map((v, i) => ({ v, i })).filter((x) => x.v != null)
  if (pts.length < 2) return null
  const max = Math.max(...pts.map((x) => x.v as number), 1)
  const x = (i: number) =>
    (i / Math.max(values.length - 1, 1)) * (width - 4) + 2
  const y = (v: number) => height - 3 - (v / max) * (height - 6)
  const d = pts
    .map((pt, k) => `${k ? 'L' : 'M'}${x(pt.i)},${y(pt.v as number)}`)
    .join('')
  const first = pts[0] as { i: number }
  const last = pts[pts.length - 1] as { i: number; v: number }
  return (
    <svg
      width={width}
      height={height}
      role="img"
      aria-label={label}
      style={{ display: 'block', overflow: 'visible' }}
    >
      <path
        d={`${d}L${x(last.i)},${height}L${x(first.i)},${height}Z`}
        fill={color}
        opacity={0.12}
      />
      <path d={d} fill="none" stroke={color} strokeWidth={2} />
      <circle cx={x(last.i)} cy={y(last.v)} r={3} fill={color} />
    </svg>
  )
}

/**
 * Biểu đồ theo ngày: chuỗi chính (vùng) ở trên, chuỗi phụ (cột) ở dưới, chung
 * trục ngày. Hai đại lượng khác thang đo nên tách hai khung, không dùng hai trục.
 */
export function DayChart({
  days,
  line: lineVals,
  bars: barVals,
  barLabel,
  emptyText,
  ariaLabel,
  tooltip,
}: {
  days: string[]
  /** Chuỗi chính (vùng ở trên); null = ngày chưa có số. */
  line: (number | null)[]
  /** Chuỗi phụ (cột ở dưới, thang đo riêng). */
  bars: number[]
  barLabel: string
  emptyText: string
  ariaLabel: string
  tooltip: (i: number) => ReactNode
}) {
  const p = usePalette()
  const clip = useId()
  const [hover, setHover] = useState<number | null>(null)
  // Vẽ theo bề rộng thật để chữ trục giữ đúng cỡ trên điện thoại.
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(1000)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      if (e) setW(Math.max(280, Math.round(e.contentRect.width)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H1 = W < 600 ? 140 : 200
  const H2 = 56
  const GAP = 26
  const L = W < 600 ? 40 : 52
  const R = 12
  const n = days.length
  const plotW = W - L - R
  const step = plotW / Math.max(n, 1)
  const cx = (i: number) => L + step * i + step / 2
  const maxV = Math.max(...lineVals.map((v) => v ?? 0), 1)
  const niceMax = (() => {
    const pow = 10 ** Math.floor(Math.log10(maxV))
    return Math.ceil(maxV / pow) * pow
  })()
  const yV = (v: number) => 12 + (H1 - 12) * (1 - v / niceMax)
  const maxP = Math.max(...barVals, 1)
  const top2 = H1 + GAP
  const hasViews = lineVals.some((v) => v != null)

  const pts = lineVals
    .map((v, i) => ({ i, v }))
    .filter((x): x is { i: number; v: number } => x.v != null)
  const line = pts.map((pt, k) => `${k ? 'L' : 'M'}${cx(pt.i)},${yV(pt.v)}`)
  const area =
    pts.length > 1
      ? `${line.join('')}L${cx((pts.at(-1) as { i: number }).i)},${H1}L${cx((pts[0] as { i: number }).i)},${H1}Z`
      : ''
  const ticks = [0, niceMax / 2, niceMax]
  const labelEvery = Math.ceil(n / (W < 600 ? 4 : 7))
  const hv = hover != null ? lineVals[hover] : undefined

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${top2 + H2 + 24}`}
        role="img"
        aria-label={ariaLabel}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          // Cả cột ngày là vùng rê chuột, rộng hơn nét vẽ.
          const box = e.currentTarget.getBoundingClientRect()
          const x = ((e.clientX - box.left) / box.width) * W
          const i = Math.floor((x - L) / step)
          setHover(i >= 0 && i < n ? i : null)
        }}
      >
        <defs>
          <clipPath id={clip}>
            <rect x={L} y={0} width={plotW} height={H1} />
          </clipPath>
        </defs>
        {hasViews &&
          ticks.map((t) => (
            <g key={t}>
              <line
                x1={L}
                x2={W - R}
                y1={yV(t)}
                y2={yV(t)}
                stroke={p.rowLine}
              />
              <text
                x={L - 8}
                y={yV(t) + 4}
                textAnchor="end"
                fontSize={12}
                fill={p.dim}
              >
                {Intl.NumberFormat('vi-VN', { notation: 'compact' }).format(t)}
              </text>
            </g>
          ))}
        <text x={L} y={top2 - 8} fontSize={12} fill={p.dim}>
          {barLabel}
        </text>
        {hasViews ? (
          <g clipPath={`url(#${clip})`}>
            <path d={area} fill={p.sky} opacity={0.14} />
            <path
              d={line.join('')}
              fill="none"
              stroke={p.sky}
              strokeWidth={2}
            />
          </g>
        ) : (
          <text
            x={L + plotW / 2}
            y={H1 / 2}
            textAnchor="middle"
            fontSize={14}
            fill={p.muted}
          >
            {emptyText}
          </text>
        )}
        {days.map((day, i) => {
          const bv = barVals[i] ?? 0
          const bh = (bv / maxP) * (H2 - 4)
          return (
            <g key={day}>
              {bv > 0 && (
                <rect
                  x={cx(i) - Math.min(step * 0.3, 8)}
                  y={top2 + H2 - bh}
                  width={Math.min(step * 0.6, 16)}
                  height={bh}
                  rx={3}
                  fill={hover === i ? p.text2 : p.lineStrong}
                />
              )}
              {i % labelEvery === 0 && (
                <text
                  x={cx(i)}
                  y={top2 + H2 + 18}
                  textAnchor="middle"
                  fontSize={12}
                  fill={p.dim}
                >
                  {dayLabel(day)}
                </text>
              )}
            </g>
          )
        })}
        <line
          x1={L}
          x2={W - R}
          y1={top2 + H2}
          y2={top2 + H2}
          stroke={p.lineStrong}
        />
        {hover != null && (
          <g pointerEvents="none">
            <line
              x1={cx(hover)}
              x2={cx(hover)}
              y1={0}
              y2={top2 + H2}
              stroke={p.dim}
              strokeDasharray="3 3"
            />
            {hv != null && (
              <circle
                cx={cx(hover)}
                cy={yV(hv)}
                r={5}
                fill={p.sky}
                stroke={p.panel}
                strokeWidth={2}
              />
            )}
          </g>
        )}
      </svg>
      {hover != null && (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: 0,
            left: `${(cx(hover) / W) * 100}%`,
            transform: `translateX(${hover > n / 2 ? 'calc(-100% - 12px)' : '12px'})`,
            pointerEvents: 'none',
            background: p.text,
            color: p.bg,
            borderRadius: 8,
            padding: '8px 12px',
            fontSize: 13,
            lineHeight: 1.5,
            whiteSpace: 'nowrap',
          }}
        >
          <div style={{ fontWeight: 700 }}>{dayLabel(days[hover] ?? '')}</div>
          {tooltip(hover)}
        </div>
      )}
    </div>
  )
}

/** Lượt xem theo ngày + số bài tool đã đăng. */
export function DailyChart({ series }: { series: OverviewDay[] }) {
  return (
    <DayChart
      days={series.map((s) => s.day)}
      line={series.map((s) => s.views)}
      bars={series.map((s) => s.published)}
      barLabel="Bài tool đã đăng"
      emptyText="Chưa có số liệu lượt xem từ Facebook"
      ariaLabel="Lượt xem và số bài đã đăng theo ngày"
      tooltip={(i) => {
        const d = series[i]
        return (
          <>
            <div>Lượt xem: {fmt(d?.views)}</div>
            <div>Tương tác: {fmt(d?.engagements)}</div>
            <div>Bài đã đăng: {d?.published ?? 0}</div>
          </>
        )
      }}
    />
  )
}

/** "4 ngày 17 giờ", "3 giờ 15 phút", "18 giây" — như Facebook hiển thị. */
export function fmtDuration(ms: number | null | undefined): string {
  if (ms == null) return '—'
  const s = ms / 1000
  if (s < 60)
    return `${s.toLocaleString('vi-VN', { maximumFractionDigits: s < 10 ? 1 : 0 })} giây`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} phút ${Math.round(s % 60)} giây`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} giờ ${m % 60} phút`
  return `${Math.floor(h / 24)} ngày ${h % 24} giờ`
}

/**
 * Tỉ lệ người còn xem theo thời gian của video (một chuỗi, trục y 0–100%).
 * Các mốc chia đều thời lượng video.
 */
export function RetentionChart({
  points,
  lengthSec,
}: {
  points: number[]
  lengthSec: number | null
}) {
  const p = usePalette()
  const [hover, setHover] = useState<number | null>(null)
  const W = 640
  const H = 180
  const L = 44
  const R = 12
  const T = 10
  const B = 26
  const n = points.length
  const x = (i: number) => L + (i / Math.max(n - 1, 1)) * (W - L - R)
  const y = (v: number) => T + (1 - Math.min(Math.max(v, 0), 1)) * (H - T - B)
  const line = points.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('')
  const area = `${line}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`
  const at = (i: number) =>
    lengthSec != null
      ? `giây ${Math.round((i / Math.max(n - 1, 1)) * lengthSec)}`
      : `${Math.round((i / Math.max(n - 1, 1)) * 100)}% video`
  const h = hover != null ? points[hover] : undefined
  return (
    <div style={{ position: 'relative', maxWidth: W }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Tỉ lệ người còn xem theo thời gian video"
        style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - box.left) / box.width) * W
          const i = Math.round(((px - L) / (W - L - R)) * (n - 1))
          setHover(i >= 0 && i < n ? i : null)
        }}
      >
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={p.rowLine} />
            <text
              x={L - 8}
              y={y(t) + 4}
              textAnchor="end"
              fontSize={12}
              fill={p.dim}
            >
              {t * 100}%
            </text>
          </g>
        ))}
        <path d={area} fill={p.sky} opacity={0.14} />
        <path d={line} fill="none" stroke={p.sky} strokeWidth={2} />
        <text x={L} y={H - 6} fontSize={12} fill={p.dim}>
          Bắt đầu
        </text>
        <text x={W - R} y={H - 6} textAnchor="end" fontSize={12} fill={p.dim}>
          {lengthSec != null
            ? `Hết (${Math.round(lengthSec)} giây)`
            : 'Hết video'}
        </text>
        {hover != null && h !== undefined && (
          <g pointerEvents="none">
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={T}
              y2={y(0)}
              stroke={p.dim}
              strokeDasharray="3 3"
            />
            <circle
              cx={x(hover)}
              cy={y(h)}
              r={5}
              fill={p.sky}
              stroke={p.panel}
              strokeWidth={2}
            />
          </g>
        )}
      </svg>
      {hover != null && h !== undefined && (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: 0,
            left: `${(x(hover) / W) * 100}%`,
            transform: `translateX(${hover > n / 2 ? 'calc(-100% - 12px)' : '12px'})`,
            pointerEvents: 'none',
            background: p.text,
            color: p.bg,
            borderRadius: 8,
            padding: '6px 10px',
            fontSize: 13,
            whiteSpace: 'nowrap',
          }}
        >
          <b>{Math.round(h * 100)}%</b> người còn xem ở {at(hover)}
        </div>
      )}
    </div>
  )
}
