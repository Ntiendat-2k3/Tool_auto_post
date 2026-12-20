import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { PAGE_RANGES } from '@tap/shared'
import { Alert } from 'antd'
import { useOverview, useSyncOverview } from '../features/overview/overview.api'
import { PageDetail } from '../features/overview/ui/PageDetail'
import { PagesOverview, trendOf } from '../features/overview/ui/PagesOverview'
import { formatVn } from '../shared/lib/time'
import { Segmented, usePalette } from '../shared/ui/atoms/design'

/** ky: kỳ đang xem (mặc định 30 ngày). Trang "Tất cả trang" chỉ dùng 7/30. */
type Search = { trang?: string; ky?: number }

export const Route = createFileRoute('/')({
  validateSearch: (s: Record<string, unknown>): Search => ({
    // Gõ tay ?trang=123 thì bộ định tuyến đọc ra số; link trong app luôn là chuỗi.
    trang:
      typeof s.trang === 'string' && s.trang
        ? s.trang
        : typeof s.trang === 'number'
          ? String(s.trang)
          : undefined,
    ky:
      (PAGE_RANGES as readonly number[]).includes(Number(s.ky)) &&
      Number(s.ky) !== 30
        ? Number(s.ky)
        : undefined,
  }),
  component: Overview,
})

const WEEKDAY = [
  'CHỦ NHẬT',
  'THỨ HAI',
  'THỨ BA',
  'THỨ TƯ',
  'THỨ NĂM',
  'THỨ SÁU',
  'THỨ BẢY',
]

function Overview() {
  const p = usePalette()
  const { trang, ky } = Route.useSearch()
  const navigate = useNavigate({ from: '/' })
  // Kỳ 1/14/28/60 chỉ có ở trang chi tiết; về "Tất cả trang" thì dùng 30.
  const days = trang ? (ky ?? 30) : ky === 7 ? 7 : 30
  const overview = useOverview(days)
  const sync = useSyncOverview()
  const data = overview.data

  const syncButton = (
    <button
      type="button"
      className="ov-pill"
      disabled={sync.isPending || sync.isSuccess}
      onClick={() => sync.mutate()}
      style={{
        minHeight: 44,
        border: `1px solid ${p.lineStrong}`,
        background: 'transparent',
        color: p.text,
      }}
    >
      {sync.isSuccess ? 'Đang đồng bộ…' : 'Đồng bộ ngay'}
    </button>
  )
  const toolbar = (
    <div
      style={{
        display: 'flex',
        gap: 10,
        flexWrap: 'wrap',
        alignItems: 'center',
      }}
    >
      <Segmented<'7' | '30'>
        label="Khoảng thời gian"
        value={days === 7 ? '7' : '30'}
        onChange={(v) =>
          void navigate({
            search: (s) => ({ ...s, ky: v === '7' ? 7 : undefined }),
          })
        }
        options={[
          { value: '7', label: '7 ngày' },
          { value: '30', label: '30 ngày' },
        ]}
      />
      {syncButton}
    </div>
  )

  if (overview.isError)
    return <Alert type="error" showIcon title={overview.error.message} />
  if (!data) return <div style={{ color: p.muted }}>Đang tải số liệu…</div>

  if (trang)
    return (
      <PageDetail
        data={data}
        pageId={trang}
        toolbar={syncButton}
        period={days}
        pending={overview.isPlaceholderData}
        onPeriod={(n) =>
          void navigate({
            search: (s) => ({ ...s, ky: n === 30 ? undefined : n }),
          })
        }
      />
    )

  const up = data.pages.filter((x) => trendOf(x) === 'up').length
  const down = data.pages.filter((x) => trendOf(x) === 'down').length
  const now = new Date()
  const header = (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        gap: 16,
      }}
    >
      <div>
        <div
          style={{
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: '0.12em',
            color: p.dim,
          }}
        >
          {WEEKDAY[now.getDay()]} · {formatVn(now.toISOString(), 'DD.MM.YYYY')}
          {data.lastSyncAt &&
            ` · ĐỒNG BỘ LÚC ${formatVn(data.lastSyncAt, 'HH:mm')}`}
        </div>
        <h1
          style={{
            margin: '6px 0 0',
            fontSize: 'clamp(30px, 7vw, 44px)',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            lineHeight: 1.1,
          }}
        >
          {data.pages.length} trang
          {up + down === 0 ? (
            ' · chưa có biến động lớn'
          ) : (
            <>
              {' · '}
              {up > 0 && <span style={{ color: p.mint }}>{up} đang lên</span>}
              {up > 0 && down > 0 && ', '}
              {down > 0 && (
                <span style={{ color: p.rose }}>{down} đang tụt</span>
              )}
            </>
          )}
        </h1>
      </div>
      {toolbar}
    </div>
  )
  return <PagesOverview data={data} header={header} />
}
