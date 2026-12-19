import { InfoCircleOutlined } from '@ant-design/icons'
import type { ContentPost } from '@tap/shared'
import { Tooltip } from 'antd'
import type { ReactNode } from 'react'
import { usePalette } from '../../../shared/ui/atoms/design'
import { fmt } from './charts'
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
const SOURCE_LABEL: Record<string, string> = {
  page_owned: 'Trang tự đăng',
  shared: 'Được chia sẻ',
}

function Card({
  title,
  hint,
  children,
}: {
  title: string
  hint: string
  children: ReactNode
}) {
  const p = usePalette()
  return (
    <div
      style={{
        background: p.card2,
        borderRadius: 10,
        padding: 12,
        display: 'grid',
        gap: 8,
        alignContent: 'start',
      }}
    >
      <Tooltip title={hint}>
        <div style={{ fontWeight: 700 }}>
          {title} <InfoCircleOutlined style={{ fontSize: 11, opacity: 0.6 }} />
        </div>
      </Tooltip>
      {children}
    </div>
  )
}

/** Thẻ chưa có số: ghi rõ "Chưa có dữ liệu" và lý do. */
function Empty({ reason }: { reason: string }) {
  const p = usePalette()
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      <div style={{ fontWeight: 600, color: p.amber }}>Chưa có dữ liệu</div>
      <div style={{ color: p.muted, fontSize: 12 }}>{reason}</div>
    </div>
  )
}

const NO_DATA_YET =
  'Facebook chưa trả số liệu này cho bài, sẽ tự cập nhật ở lần đồng bộ sau'

function Bar({
  label,
  value,
  ratio,
}: {
  label: string
  value: string
  ratio: number
}) {
  const p = usePalette()
  return (
    <div style={{ display: 'grid', gap: 3, fontSize: 13 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span>{label}</span>
        <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
          {value}
        </span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: p.rowLine }}>
        <div
          style={{
            width: `${Math.max(0, Math.min(1, ratio)) * 100}%`,
            height: '100%',
            borderRadius: 3,
            background: p.sky,
          }}
        />
      </div>
    </div>
  )
}

const shareBars = (rows: Share[]) =>
  rows.map((s) => (
    <Bar
      key={s.key}
      label={s.label}
      value={pctText(s.pct)}
      ratio={s.pct / 100}
    />
  ))

/** Các khối số liệu chia nhỏ của một bài, đúng nghĩa chỉ số Facebook trả. */
export function PostBreakdown({ r }: { r: ContentPost }) {
  const p = usePalette()
  const isVideo = r.kind === 'reel' || r.kind === 'video'
  const follow = share(r.viewsFromFollowers, r.viewsFromNonFollowers)
  const demo = r.viewTimeByAgeGender ? ageGender(r.viewTimeByAgeGender) : null
  const countries = r.viewTimeByCountry
    ? topShares(r.viewTimeByCountry, countryLabel)
    : []
  const sources = r.viewsByDistribution
    ? topShares(r.viewsByDistribution, (k) => SOURCE_LABEL[k] ?? k)
    : []

  return (
    <div
      style={{
        display: 'grid',
        gap: 12,
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
      }}
    >
      <Card
        title="Người xem theo dõi trang"
        hint="Tỉ lệ lượt xem đến từ người đã theo dõi trang và người chưa theo dõi (Facebook tính theo lượt xem, không phải số người)."
      >
        {follow ? (
          <>
            <div style={{ display: 'flex', gap: 24 }}>
              <div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>
                  {pctText(follow[0])}
                </div>
                <div style={{ fontSize: 12, color: p.muted }}>
                  Người theo dõi
                </div>
              </div>
              <div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>
                  {pctText(follow[1])}
                </div>
                <div style={{ fontSize: 12, color: p.muted }}>
                  Người chưa theo dõi
                </div>
              </div>
            </div>
            <div style={{ fontSize: 12, color: p.muted }}>
              {fmt(r.viewsFromFollowers)} / {fmt(r.viewsFromNonFollowers)} lượt
              xem
            </div>
          </>
        ) : (
          <Empty reason={NO_DATA_YET} />
        )}
      </Card>

      {isVideo && (
        <>
          <Card
            title="Loại lượt xem"
            hint="Lượt xem: số lần bài hiện trên màn hình người xem. Xem tối thiểu 3 giây: số lần video được xem từ 3 giây trở lên, hoặc gần hết video nếu video ngắn hơn (định nghĩa của Facebook)."
          >
            {r.views != null || r.views3s != null ? (
              <>
                <Bar
                  label="Lượt xem"
                  value={fmt(r.views)}
                  ratio={r.views ? 1 : 0}
                />
                <Bar
                  label="Lượt xem trong tối thiểu 3 giây"
                  value={fmt(r.views3s)}
                  ratio={r.views && r.views3s != null ? r.views3s / r.views : 0}
                />
              </>
            ) : (
              <Empty reason={NO_DATA_YET} />
            )}
          </Card>

          <Card
            title="Độ tuổi & giới tính (theo thời gian xem)"
            hint="Tỉ trọng thời gian xem theo nhóm tuổi và giới tính, trong các nhóm Facebook trả về (nhóm khán giả chính). Khác với app Facebook (tính theo người xem): API của Facebook chỉ cung cấp số này theo thời gian xem."
          >
            {demo ? (
              <>
                {demo.genders && (
                  <div style={{ fontSize: 12, color: p.muted }}>
                    {demo.genders
                      .map((g) => `${pctText(g.pct)} ${g.label}`)
                      .join(' · ')}
                  </div>
                )}
                {shareBars(demo.ages)}
              </>
            ) : (
              <Empty reason={DEMOGRAPHIC_EMPTY} />
            )}
          </Card>

          <Card
            title="Quốc gia (theo thời gian xem)"
            hint="Tỉ trọng thời gian xem theo quốc gia, trong các quốc gia Facebook trả về (nhóm quốc gia hàng đầu). API của Facebook chỉ cung cấp số này theo thời gian xem, không theo số người."
          >
            {countries.length ? (
              shareBars(countries)
            ) : (
              <Empty reason={DEMOGRAPHIC_EMPTY} />
            )}
          </Card>

          <Card
            title="Nguồn lượt xem ≥3 giây"
            hint="Lượt xem từ 3 giây trở lên chia theo bài do trang tự đăng hay được người khác chia sẻ. Facebook không cung cấp nguồn chi tiết (bảng feed, tab Reels…) qua API."
          >
            {sources.length ? (
              shareBars(sources)
            ) : (
              <Empty reason={NO_DATA_YET} />
            )}
          </Card>
        </>
      )}
    </div>
  )
}
