import './content-modal.css'
import { ExportOutlined, InfoCircleOutlined } from '@ant-design/icons'
import type { ContentPost } from '@tap/shared'
import { Tooltip } from 'antd'
import { type ReactNode, useState } from 'react'
import { formatVn } from '../../../shared/lib/time'
import { usePalette } from '../../../shared/ui/atoms/design'
import { fmt, fmtDuration, RetentionChart } from './charts'
import {
  ageGender,
  countryLabel,
  type Share,
  share,
  topShares,
} from './post-breakdown'

const pctText = (v: number) =>
  `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`

const DEMOGRAPHIC_EMPTY =
  'Facebook chỉ trả khi bài có khoảng 100 người xem trở lên'
const NO_DATA_YET =
  'Facebook chưa trả số liệu này cho bài, sẽ tự cập nhật ở lần đồng bộ sau'
const SOURCE_LABEL: Record<string, string> = {
  page_owned: 'Trang tự đăng',
  shared: 'Được chia sẻ',
}
/** Thứ tự và tên như app Facebook. */
const REACTIONS: [key: string, label: string, icon: string][] = [
  ['like', 'Thích', '👍'],
  ['love', 'Yêu thích', '❤️'],
  ['care', 'Thương thương', '🥰'],
  ['haha', 'Haha', '😆'],
  ['wow', 'Wow', '😮'],
  ['sorry', 'Buồn', '😢'],
  ['anger', 'Phẫn nộ', '😡'],
]

export function Block({
  title,
  hint,
  wide,
  children,
}: {
  title: ReactNode
  hint?: string
  wide?: boolean
  children: ReactNode
}) {
  const p = usePalette()
  return (
    <section
      style={{
        background: p.card2,
        borderRadius: 12,
        padding: 16,
        display: 'grid',
        gap: 12,
        alignContent: 'start',
        gridColumn: wide ? '1 / -1' : undefined,
        minWidth: 0,
      }}
    >
      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
        {title}
        {hint && (
          <Tooltip title={hint}>
            <InfoCircleOutlined
              aria-label={hint}
              style={{ fontSize: 12, opacity: 0.6, marginLeft: 6 }}
            />
          </Tooltip>
        )}
      </h3>
      {children}
    </section>
  )
}

/** Chưa có số: ghi rõ "Chưa có dữ liệu" và lý do, không hiện 0. */
export function Empty({ reason }: { reason: string }) {
  const p = usePalette()
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      <div style={{ fontWeight: 600, color: p.amber }}>Chưa có dữ liệu</div>
      <div style={{ color: p.muted, fontSize: 12 }}>{reason}</div>
    </div>
  )
}

function Row({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 12,
        fontSize: 14,
      }}
    >
      <span>{label}</span>
      <b style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</b>
    </div>
  )
}

export function Bar({ s }: { s: Share }) {
  const p = usePalette()
  return (
    <div style={{ display: 'grid', gap: 4, fontSize: 13 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span>{s.label}</span>
        <b style={{ fontVariantNumeric: 'tabular-nums' }}>{pctText(s.pct)}</b>
      </div>
      <div style={{ height: 8, borderRadius: 4, background: p.rowLine }}>
        <div
          style={{
            width: `${Math.max(0, Math.min(100, s.pct))}%`,
            height: '100%',
            borderRadius: 4,
            background: p.sky,
          }}
        />
      </div>
    </div>
  )
}

/** Vòng tròn hai phần: người theo dõi (xanh) / chưa theo dõi (sáng). */
export function FollowerDonut({
  followers,
  nonFollowers,
  emptyReason = NO_DATA_YET,
}: {
  followers: number | null
  nonFollowers: number | null
  emptyReason?: string
}) {
  const p = usePalette()
  const sh = share(followers, nonFollowers)
  if (!sh) return <Empty reason={emptyReason} />
  const r = 38
  const c = 2 * Math.PI * r
  const legend: [string, string, number, number | null][] = [
    ['Người theo dõi', p.sky, sh[0], followers],
    ['Người chưa theo dõi', p.text2, sh[1], nonFollowers],
  ]
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 20,
        flexWrap: 'wrap',
      }}
    >
      <svg
        viewBox="0 0 100 100"
        width={104}
        height={104}
        role="img"
        aria-label={`Người theo dõi ${pctText(sh[0])}, người chưa theo dõi ${pctText(sh[1])}`}
        style={{ flex: '0 0 auto' }}
      >
        <circle
          cx={50}
          cy={50}
          r={r}
          fill="none"
          stroke={p.text2}
          strokeWidth={12}
        />
        <circle
          cx={50}
          cy={50}
          r={r}
          fill="none"
          stroke={p.sky}
          strokeWidth={12}
          strokeDasharray={`${(sh[0] / 100) * c} ${c}`}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <div style={{ display: 'grid', gap: 10, flex: '1 1 160px', minWidth: 0 }}>
        {legend.map(([label, color, pct, n]) => (
          <div
            key={label}
            style={{
              display: 'grid',
              gridTemplateColumns: '10px 1fr auto',
              gap: 8,
              alignItems: 'baseline',
            }}
          >
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: color,
              }}
            />
            <span style={{ fontSize: 13 }}>
              {label}
              <span style={{ color: p.muted }}> · {fmt(n)} lượt xem</span>
            </span>
            <b style={{ fontSize: 16 }}>{pctText(pct)}</b>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Lượt xem cộng dồn theo giờ kể từ lúc đăng, từ các mốc tool ghi. */
function TimelineChart({ r }: { r: ContentPost }) {
  const p = usePalette()
  const t0 = Date.parse(r.createdTime)
  const real = r.snapshots
    .filter((s) => s.views != null)
    .map((s) => ({ h: (Date.parse(s.at) - t0) / 3_600_000, v: s.views ?? 0 }))
  // Chỉ nối từ 0 lúc đăng khi mốc đầu ghi ngay sau đó; ghi muộn thì không vẽ đoạn đoán.
  const firstH = real[0]?.h ?? 0
  const lateStart = firstH > 2
  const pts = lateStart ? real : [{ h: 0, v: 0 }, ...real]
  const late =
    firstH >= 48
      ? `${Math.round(firstH / 24)} ngày`
      : `${Math.round(firstH)} giờ`
  const W = 1000
  const H = 160
  const maxH = Math.max(1, ...pts.map((x) => x.h))
  const maxV = Math.max(1, ...pts.map((x) => x.v))
  const x = (h: number) => (h / maxH) * W
  const y = (v: number) => H - 10 - (v / maxV) * (H - 24)
  const d = `M${pts.map((q) => `${x(q.h).toFixed(1)},${y(q.v).toFixed(1)}`).join(' L')}`
  const unit = maxH > 72 ? 'ngày' : 'giờ'
  const tick = (k: number) => {
    const h = (maxH * k) / 4
    return unit === 'ngày'
      ? `${Math.round(h / 24)} ngày`
      : `${Math.round(h)} giờ`
  }
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Lượt xem cộng dồn theo thời gian kể từ lúc đăng"
        style={{ width: '100%', height: 160, display: 'block' }}
      >
        <line x1={0} x2={W} y1={y(maxV)} y2={y(maxV)} stroke={p.rowLine} />
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke={p.lineStrong} />
        <path
          d={`${d} L${x(pts.at(-1)?.h ?? 0)},${y(0)} L0,${y(0)} Z`}
          fill={p.sky}
          opacity={0.14}
        />
        <path
          d={d}
          fill="none"
          stroke={p.sky}
          strokeWidth={2.5}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 12,
          color: p.dim,
          marginTop: 4,
        }}
      >
        <span>{lateStart ? '' : 'Lúc đăng'}</span>
        <span>{tick(1)}</span>
        <span>{tick(2)}</span>
        <span>{tick(3)}</span>
        <span>{tick(4)}</span>
      </div>
      {lateStart && (
        <div style={{ fontSize: 12, color: p.muted, marginTop: 6 }}>
          Tool bắt đầu ghi từ {late} sau khi đăng; trước đó không có số theo
          giờ.
        </div>
      )}
    </div>
  )
}

function Audience({ r }: { r: ContentPost }) {
  const p = usePalette()
  const [tab, setTab] = useState<'age' | 'country'>('age')
  const demo = r.viewTimeByAgeGender ? ageGender(r.viewTimeByAgeGender) : null
  const countries = r.viewTimeByCountry
    ? topShares(r.viewTimeByCountry, countryLabel)
    : []
  const tabStyle = (on: boolean) => ({
    border: 0,
    borderRadius: 999,
    padding: '0 14px',
    minHeight: 36,
    fontWeight: 600,
    cursor: 'pointer',
    background: on ? p.sel : 'transparent',
    color: on ? p.text : p.muted,
  })
  return (
    <>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          aria-pressed={tab === 'age'}
          style={tabStyle(tab === 'age')}
          onClick={() => setTab('age')}
        >
          Độ tuổi và giới tính
        </button>
        <button
          type="button"
          aria-pressed={tab === 'country'}
          style={tabStyle(tab === 'country')}
          onClick={() => setTab('country')}
        >
          Quốc gia hàng đầu
        </button>
      </div>
      {tab === 'age' ? (
        demo ? (
          <>
            {demo.genders && (
              <div style={{ fontSize: 12, color: p.muted }}>
                {demo.genders
                  .map((g) => `${pctText(g.pct)} ${g.label}`)
                  .join(' · ')}
              </div>
            )}
            {demo.ages.map((s) => (
              <Bar key={s.key} s={s} />
            ))}
          </>
        ) : (
          <Empty reason={DEMOGRAPHIC_EMPTY} />
        )
      ) : countries.length ? (
        countries.map((s) => <Bar key={s.key} s={s} />)
      ) : (
        <Empty reason={DEMOGRAPHIC_EMPTY} />
      )}
    </>
  )
}

/** Chi tiết một bài, bố cục như "Thông tin chi tiết về bài viết" của Facebook. */
export function PostDetail({ r }: { r: ContentPost }) {
  const p = usePalette()
  const isVideo = r.kind === 'reel' || r.kind === 'video'
  const interactions = r.reactions + r.comments + r.shares
  const avgPct =
    r.avgWatchMs != null && r.lengthSec
      ? Math.min(100, (r.avgWatchMs / 1000 / r.lengthSec) * 100)
      : null
  const sources = r.viewsByDistribution
    ? topShares(r.viewsByDistribution, (k) => SOURCE_LABEL[k] ?? k)
    : []
  const tile = (n: number | null, label: string) => (
    <div style={{ background: p.rowLine, borderRadius: 10, padding: 12 }}>
      <b style={{ fontSize: 16 }}>{fmt(n)}</b>
      <div style={{ fontSize: 12, color: p.muted }}>{label}</div>
    </div>
  )

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          justifyContent: 'space-between',
          fontSize: 13,
          color: p.muted,
        }}
      >
        <div
          style={{ whiteSpace: 'pre-wrap', color: p.text, flex: '1 1 320px' }}
        >
          {r.message || '(không có chữ)'}
        </div>
        <div>
          Số liệu cập nhật lúc {formatVn(r.updatedAt, 'HH:mm DD/MM')}
          {r.permalink && (
            <>
              {' · '}
              <a href={r.permalink} target="_blank" rel="noopener noreferrer">
                Mở trên Facebook <ExportOutlined />
              </a>
            </>
          )}
        </div>
      </div>

      <div className="pd-post-grid">
        <Block
          title="Lượt xem theo thời gian"
          hint="Facebook không trả lượt xem theo giờ: tool tự ghi mốc mỗi giờ trong 48 giờ đầu, sau đó mỗi lần đồng bộ (3 giờ) tới 7 ngày."
          wide
        >
          {r.snapshots.length ? (
            <TimelineChart r={r} />
          ) : (
            <Empty reason="Tool bắt đầu ghi mốc từ 20/12/2026, chỉ với bài trong 7 ngày đầu. Bài đăng trước đó hoặc chưa qua lần đồng bộ nào thì không có đường này." />
          )}
          <Row label="Lượt xem" value={fmt(r.views)} />
          <Row label="Người xem" value={fmt(r.viewers)} />
          <Row
            label="Lượt xem trung bình trên mỗi người xem"
            value={
              r.views != null && r.viewers
                ? (r.views / r.viewers).toLocaleString('vi-VN', {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })
                : '—'
            }
          />
        </Block>

        {isVideo && (
          <Block title="Tỷ lệ giữ chân đối tượng">
            <div style={{ fontSize: 13, color: p.muted }}>
              Thời gian xem trung bình:{' '}
              <b style={{ color: p.text }}>{fmtDuration(r.avgWatchMs)}</b>
            </div>
            {r.retention && r.retention.length > 1 ? (
              <RetentionChart points={r.retention} lengthSec={r.lengthSec} />
            ) : (
              <Empty reason="Facebook chưa có biểu đồ giữ chân cho video này (cần có người xem)." />
            )}
            <Row
              label="Lượt xem trong tối thiểu 3 giây"
              value={fmt(r.views3s)}
            />
            <Row label="Thời gian xem" value={fmtDuration(r.viewTimeMs)} />
            <Row
              label={
                <Tooltip title="Tool tính: thời gian xem trung bình ÷ thời lượng video (tối đa 100%).">
                  <span>Phần trăm video đã xem trung bình</span>
                </Tooltip>
              }
              value={avgPct == null ? '—' : pctText(Math.round(avgPct))}
            />
          </Block>
        )}

        <Block title={`${fmt(interactions)} lượt tương tác`}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
              gap: 8,
            }}
          >
            {tile(r.reactions, 'Cảm xúc')}
            {tile(r.clicks, 'Lượt click')}
            {tile(r.comments, 'Bình luận')}
            {tile(r.shares, 'Lượt chia sẻ')}
          </div>
          <div style={{ fontWeight: 700 }}>Cảm xúc theo loại</div>
          {r.reactionsByType ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {REACTIONS.map(([k, label, icon]) => {
                const n = r.reactionsByType?.[k] ?? 0
                return (
                  <Tooltip key={k} title={label}>
                    <span
                      role="img"
                      aria-label={`${label}: ${fmt(n)}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 10px',
                        borderRadius: 999,
                        background: p.panel,
                        opacity: n ? 1 : 0.45,
                      }}
                    >
                      <span aria-hidden style={{ fontSize: 18, lineHeight: 1 }}>
                        {icon}
                      </span>
                      <b style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {fmt(n)}
                      </b>
                    </span>
                  </Tooltip>
                )
              })}
            </div>
          ) : (
            <Empty reason={NO_DATA_YET} />
          )}
        </Block>

        <Block
          title="Người theo dõi so với Người chưa theo dõi"
          hint="Tính theo lượt xem (Facebook không tách theo số người)."
        >
          <FollowerDonut
            followers={r.viewsFromFollowers}
            nonFollowers={r.viewsFromNonFollowers}
          />
          {isVideo && (
            <div
              style={{
                borderTop: `1px solid ${p.rowLine}`,
                paddingTop: 10,
                textAlign: 'center',
              }}
            >
              <b style={{ fontSize: 20 }}>{fmt(r.followsGained)}</b>
              <div style={{ fontSize: 12, color: p.muted }}>Lượt theo dõi</div>
            </div>
          )}
        </Block>

        {isVideo && (
          <Block
            title="Cách mọi người tìm thấy nội dung của bạn"
            hint="Lượt xem ≥3 giây chia theo bài trang tự đăng hay được người khác chia sẻ. API Facebook không có nguồn chi tiết (Reels, Trang của bạn…) như app."
          >
            {sources.length ? (
              sources.map((s) => <Bar key={s.key} s={s} />)
            ) : (
              <Empty reason={NO_DATA_YET} />
            )}
          </Block>
        )}

        {isVideo && (
          <Block
            title="Người đã xem nội dung của bạn"
            hint="Theo thời gian xem, trong các nhóm Facebook trả về (app Facebook tính theo người xem)."
            wide
          >
            <Audience r={r} />
          </Block>
        )}
      </div>
    </div>
  )
}
