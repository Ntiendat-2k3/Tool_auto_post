import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DownloadOutlined,
  ExportOutlined,
  InfoCircleOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import type { ContentPost, OverviewPage } from '@tap/shared'
import { Alert, Button, Input, Modal, Select, Table, Tooltip } from 'antd'
import type { ColumnsType, SortOrder } from 'antd/es/table/interface'
import { type ReactNode, useMemo, useState } from 'react'
import { formatVn } from '../../../shared/lib/time'
import { Segmented, usePalette } from '../../../shared/ui/atoms/design'
import { useContent } from '../overview.api'
import { fmt, fmtDuration, RetentionChart } from './charts'
import { PostBreakdown } from './PostBreakdown'
import './content-modal.css'

type Kind = ContentPost['kind']
const KIND_LABEL: Record<Kind, string> = {
  reel: 'Reel',
  video: 'Video',
  photo: 'Ảnh',
  link: 'Link',
  text: 'Chữ',
}
type KindFilter = 'all' | Kind
type Source = 'all' | 'tool' | 'manual'

const engagement = (r: ContentPost) => r.reactions + r.comments + r.shares
/** Tỉ lệ tương tác trên người xem (%). */
const engagementRate = (r: ContentPost) =>
  r.viewers ? (engagement(r) / r.viewers) * 100 : null
/** Tỉ lệ người còn xem tới cuối video (%). */
const completion = (r: ContentPost) => {
  const last = r.retention?.at(-1)
  return last == null ? null : last * 100
}
const pct = (v: number | null) =>
  v == null
    ? '—'
    : `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`

/** So sánh số, ô trống luôn nằm cuối dù sắp tăng hay giảm. */
function byNum(get: (r: ContentPost) => number | null) {
  return (a: ContentPost, b: ContentPost, order?: SortOrder) => {
    const x = get(a)
    const y = get(b)
    if (x == null && y == null) return 0
    if (x == null) return order === 'ascend' ? 1 : -1
    if (y == null) return order === 'ascend' ? -1 : 1
    return x - y
  }
}

function Head({ title, hint }: { title: string; hint: string }) {
  return (
    <Tooltip title={hint}>
      <span style={{ whiteSpace: 'nowrap' }}>
        {title} <InfoCircleOutlined style={{ fontSize: 11, opacity: 0.6 }} />
      </span>
    </Tooltip>
  )
}

type Metric = {
  key: string
  title: string
  hint: string
  get: (r: ContentPost) => number | null
  show?: (r: ContentPost) => ReactNode
  /** Tiêu đề trong file CSV khi khác tiêu đề cột. */
  csvTitle?: string
  /** Chỉ hiện cột khi có ít nhất một bài có số (vd cột chỉ có ở video). */
  optional?: boolean
  width?: number
}

const METRICS: Metric[] = [
  {
    key: 'views',
    title: 'Lượt xem',
    hint: 'Số lần bài hiện trên màn hình người xem (kể cả xem lại). Facebook gọi là "Lượt xem".',
    get: (r) => r.views,
  },
  {
    key: 'viewers',
    title: 'Người xem',
    hint: 'Số người khác nhau đã xem bài ít nhất một lần.',
    get: (r) => r.viewers,
  },
  {
    key: 'engagement',
    title: 'Tương tác',
    hint: 'Cảm xúc + bình luận + chia sẻ.',
    get: engagement,
  },
  {
    key: 'rate',
    title: 'Tỉ lệ tương tác',
    hint: 'Tương tác ÷ người xem. Cho biết bài có khiến người xem hành động không, không phụ thuộc trang to hay nhỏ.',
    get: engagementRate,
    show: (r) => pct(engagementRate(r)),
  },
  {
    key: 'distribution',
    title: 'Phân phối',
    hint: 'Tool tự tính: lượt xem của bài ÷ trung vị lượt xem các bài cùng trang, cùng loại trong 30 ngày. ×2,0 = gấp đôi bài bình thường; ×0,5 = bằng một nửa. Cần ít nhất 3 bài cùng loại. Không trùng số "Lượt phân phối" của Facebook (Meta không công bố công thức) nhưng cùng ý nghĩa.',
    get: (r) => r.distribution,
    show: (r) => <Distribution value={r.distribution} />,
  },
  {
    key: 'reactions',
    title: 'Cảm xúc',
    hint: 'Thích, yêu thích, haha… cộng lại.',
    get: (r) => r.reactions,
  },
  {
    key: 'comments',
    title: 'Bình luận',
    hint: 'Tổng số bình luận (kể cả trả lời).',
    get: (r) => r.comments,
  },
  {
    key: 'shares',
    title: 'Chia sẻ',
    hint: 'Số lần bài được chia sẻ.',
    get: (r) => r.shares,
  },
  {
    key: 'follows',
    title: 'Lượt theo dõi',
    hint: 'Số người bấm theo dõi trang nhờ video này.',
    get: (r) => r.followsGained,
    optional: true,
  },
  {
    key: 'plays',
    title: 'Lượt phát',
    hint: 'Số lần video/reel bắt đầu phát (không tính phát lại).',
    get: (r) => r.plays,
    optional: true,
  },
  {
    key: 'replays',
    title: 'Phát lại',
    hint: 'Số lần reel được xem lại ngay sau khi xem hết. Cao = video cuốn.',
    get: (r) => r.replays,
    optional: true,
  },
  {
    key: 'viewTime',
    title: 'Thời gian xem',
    hint: 'Tổng thời gian mọi người đã xem video này.',
    get: (r) => r.viewTimeMs,
    show: (r) => fmtDuration(r.viewTimeMs),
    optional: true,
    width: 140,
  },
  {
    key: 'avgWatch',
    title: 'Xem trung bình',
    hint: 'Thời gian trung bình mỗi lượt phát, kể cả xem lại.',
    get: (r) => r.avgWatchMs,
    show: (r) => fmtDuration(r.avgWatchMs),
    optional: true,
    width: 130,
  },
  {
    key: 'completion',
    title: 'Xem tới cuối',
    hint: 'Tỉ lệ người còn xem ở giây cuối video (từ biểu đồ giữ chân). Mở dòng để xem cả biểu đồ.',
    get: completion,
    show: (r) => pct(completion(r)),
    optional: true,
  },
  {
    key: 'v3',
    title: 'Xem ≥ 3 giây',
    csvTitle: 'Xem ≥ 3 giây (số Facebook; ≈ là ước tính khi Facebook chưa trả)',
    hint: 'Số lượt xem từ 3 giây trở lên (hoặc gần hết video nếu video ngắn hơn) do Facebook trả về, cho cả reel và video. Khi Facebook chưa trả, tool ước tính = lượt phát × % người còn xem ở giây 3 (dấu ≈).',
    get: (r) => r.views3s ?? r.est3s,
    show: (r) => estimated(r.views3s, r.est3s),
    optional: true,
  },
  {
    key: 'v60',
    title: 'Xem ≥ 1 phút',
    csvTitle: 'Xem ≥ 1 phút (số Facebook, hoặc ước tính với reel)',
    hint: 'Số lượt xem kéo dài ít nhất 1 phút. Reel: ước tính = lượt phát × % người còn xem ở giây 60 (dấu ≈); video ngắn hơn 1 phút thì để trống vì Facebook còn đếm cả lượt xem lại, không suy ra được.',
    get: (r) => r.views60s ?? r.est60s,
    show: (r) => estimated(r.views60s, r.est60s),
    optional: true,
  },
]

/** Số Facebook nếu có, không thì số ước tính kèm dấu ≈. */
function estimated(real: number | null, est: number | null): ReactNode {
  if (real != null) return fmt(real)
  if (est == null) return '—'
  return <span title="Tool ước tính từ biểu đồ giữ chân">≈ {fmt(est)}</span>
}

function Distribution({ value }: { value: number | null }) {
  const p = usePalette()
  if (value == null) return <span>—</span>
  const shown = value.toLocaleString('vi-VN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  const up = value >= 1.2
  const down = value <= 0.8
  return (
    <span
      title={
        up
          ? 'Nổi hơn bài bình thường của trang'
          : down
            ? 'Kém hơn bài bình thường của trang'
            : 'Ngang bài bình thường của trang'
      }
      style={{
        fontWeight: 700,
        color: up ? p.mint : down ? p.rose : p.text,
        whiteSpace: 'nowrap',
      }}
    >
      {up && <ArrowUpOutlined />}
      {down && <ArrowDownOutlined />} ×{shown}
    </span>
  )
}

function toCsv(rows: ContentPost[]): string {
  const head = [
    'Ngày đăng',
    'Trang',
    'Loại',
    'Nguồn',
    'Nội dung',
    'Liên kết',
    ...METRICS.map((m) => m.csvTitle ?? m.title),
  ]
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }
  const lines = rows.map((r) =>
    [
      formatVn(r.createdTime, 'YYYY-MM-DD HH:mm'),
      r.pageName,
      KIND_LABEL[r.kind],
      r.byTool ? 'Tool' : 'Đăng tay',
      r.message ?? '',
      r.permalink ?? '',
      ...METRICS.map((m) => {
        const v = m.get(r)
        return v == null ? '' : Math.round(v * 100) / 100
      }),
    ]
      .map(esc)
      .join(','),
  )
  return `﻿${[head.join(','), ...lines].join('\n')}`
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

function Summary({ rows }: { rows: ContentPost[] }) {
  const p = usePalette()
  const sum = (get: (r: ContentPost) => number | null) => {
    let t: number | null = null
    for (const r of rows) {
      const v = get(r)
      if (v != null) t = (t ?? 0) + v
    }
    return t
  }
  const views = sum((r) => r.views)
  const viewers = sum((r) => r.viewers)
  const eng = sum(engagement)
  const plays = sum((r) => r.plays)
  const time = sum((r) => r.viewTimeMs)
  const items: [string, ReactNode, boolean?][] = [
    ['Bài', rows.length.toLocaleString('vi-VN')],
    ['Lượt xem', fmt(views)],
    ['Người xem (cộng theo bài)', fmt(viewers)],
    ['Tương tác', fmt(eng)],
    ['Tỉ lệ tương tác', pct(viewers ? ((eng ?? 0) / viewers) * 100 : null)],
    // Ba ô cuối chỉ có với video/reel: ẩn khi không có số để khỏi thành ô trống.
    ['Lượt theo dõi từ video', fmt(sum((r) => r.followsGained)), true],
    ['Thời gian xem', fmtDuration(time), true],
    [
      'Xem trung bình / lượt phát',
      fmtDuration(time != null && plays ? time / plays : null),
      true,
    ],
  ]
  return (
    <div className="cm-summary">
      {items
        .filter(([, v, videoOnly]) => !videoOnly || v !== '—')
        .map(([k, v]) => (
          <div key={k} style={{ background: p.card2 }}>
            <div style={{ fontSize: 12, color: p.muted }}>{k}</div>
            <div
              style={{
                fontSize: 18,
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {v}
            </div>
          </div>
        ))}
    </div>
  )
}

function Detail({ r }: { r: ContentPost }) {
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <DetailMain r={r} />
      <PostBreakdown r={r} />
    </div>
  )
}

function DetailMain({ r }: { r: ContentPost }) {
  const p = usePalette()
  const isVideo = r.kind === 'reel' || r.kind === 'video'
  const avgShare =
    r.avgWatchMs != null && r.lengthSec
      ? (r.avgWatchMs / 1000 / r.lengthSec) * 100
      : null
  const facts: [string, string][] = isVideo
    ? [
        [
          'Thời lượng',
          r.lengthSec != null ? fmtDuration(r.lengthSec * 1000) : '—',
        ],
        ['Xem trung bình so với thời lượng', pct(avgShare)],
        ['Xem tới cuối', pct(completion(r))],
        ['Lượt phát / phát lại', `${fmt(r.plays)} / ${fmt(r.replays)}`],
      ]
    : [
        [
          'Cảm xúc · bình luận · chia sẻ',
          `${fmt(r.reactions)} · ${fmt(r.comments)} · ${fmt(r.shares)}`,
        ],
        ['Tỉ lệ tương tác', pct(engagementRate(r))],
      ]
  facts.push(['Số liệu cập nhật lúc', formatVn(r.updatedAt, 'HH:mm DD/MM')])
  const factList = (
    <dl className="cm-facts">
      {facts.map(([k, v]) => (
        <div key={k}>
          <dt style={{ color: p.muted }}>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
  const message = r.message && (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Nội dung</div>
      <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{r.message}</div>
    </div>
  )
  if (!isVideo)
    return (
      <div className="cm-detail">
        {message ?? <div />}
        {factList}
      </div>
    )
  return (
    <div className="cm-detail">
      <div style={{ minWidth: 0, display: 'grid', gap: 16 }}>
        <div>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>
            Giữ chân người xem
          </div>
          {r.retention && r.retention.length > 1 ? (
            <RetentionChart points={r.retention} lengthSec={r.lengthSec} />
          ) : (
            <div style={{ color: p.muted, fontSize: 13 }}>
              Facebook chưa có biểu đồ giữ chân cho video này (cần có người
              xem).
            </div>
          )}
        </div>
        {message}
      </div>
      {factList}
    </div>
  )
}

/** Thư viện nội dung: số liệu từng bài của một trang (hoặc mọi trang). */
export function ContentModal({
  open,
  pageId,
  days: initialDays,
  pages,
  onClose,
}: {
  open: boolean
  pageId: string | null
  days: number
  pages: OverviewPage[]
  onClose: () => void
}) {
  const p = usePalette()
  const [page, setPage] = useState<string | null>(pageId)
  const [days, setDays] = useState<'7' | '30'>(initialDays === 7 ? '7' : '30')
  const [kind, setKind] = useState<KindFilter>('all')
  const [source, setSource] = useState<Source>('all')
  const [q, setQ] = useState('')
  const [lastKey, setLastKey] = useState(`${pageId}|${initialDays}`)
  // Mở lại cho trang khác thì bắt đầu từ trang đó.
  if (open && lastKey !== `${pageId}|${initialDays}`) {
    setLastKey(`${pageId}|${initialDays}`)
    setPage(pageId)
    setDays(initialDays === 7 ? '7' : '30')
  }
  const content = useContent(Number(days), page, open)
  const narrow =
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 600px)').matches
  const all = content.data?.posts ?? []

  const counts = useMemo(() => {
    const c: Record<KindFilter, number> = {
      all: all.length,
      reel: 0,
      video: 0,
      photo: 0,
      link: 0,
      text: 0,
    }
    for (const r of all) c[r.kind]++
    return c
  }, [all])

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return all.filter(
      (r) =>
        (kind === 'all' || r.kind === kind) &&
        (source === 'all' || (source === 'tool') === r.byTool) &&
        (!needle || (r.message ?? '').toLowerCase().includes(needle)),
    )
  }, [all, kind, source, q])

  const visible = METRICS.filter(
    (m) => !m.optional || rows.some((r) => m.get(r) != null),
  )
  const showPage = page === null

  const columns: ColumnsType<ContentPost> = [
    {
      key: 'post',
      title: 'Bài viết',
      // Trên điện thoại cột cố định sẽ che gần hết bảng, nên chỉ ghim ở màn rộng.
      fixed: narrow ? undefined : 'left',
      width: narrow ? 220 : 300,
      sorter: (a, b) => a.createdTime.localeCompare(b.createdTime),
      defaultSortOrder: 'descend',
      render: (_, r) => (
        <div className="cm-post">
          <div className="cm-thumb" style={{ background: p.card2 }}>
            {r.picture ? <img src={r.picture} alt="" loading="lazy" /> : null}
            <span style={{ background: p.text, color: p.bg }}>
              {KIND_LABEL[r.kind]}
              {r.lengthSec != null && ` · ${Math.round(r.lengthSec)}s`}
            </span>
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="cm-msg" title={r.message ?? ''}>
              {r.message?.split('\n')[0] || (
                <span style={{ color: p.dim }}>(không có chữ)</span>
              )}
            </div>
            <div style={{ fontSize: 12, color: p.muted, marginTop: 2 }}>
              {r.byTool ? (
                <b style={{ color: p.accentText }}>Tool</b>
              ) : (
                'Đăng tay'
              )}
              {' · '}
              {formatVn(r.createdTime, 'HH:mm DD/MM')}
              {showPage && ` · ${r.pageName}`}
              {r.permalink && (
                <>
                  {' · '}
                  <a
                    href={r.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Mở <ExportOutlined />
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      ),
    },
    ...visible.map((m): ColumnsType<ContentPost>[number] => ({
      key: m.key,
      title: <Head title={m.title} hint={m.hint} />,
      align: 'right',
      width: m.width ?? 116,
      sorter: byNum(m.get),
      sortDirections: ['descend', 'ascend'],
      render: (_, r) => (
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          {m.show ? m.show(r) : fmt(m.get(r))}
        </span>
      ),
    })),
  ]

  const pageName = page
    ? (pages.find((x) => x.id === page)?.name ?? 'Trang')
    : 'Tất cả trang'

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={narrow ? '100vw' : 'min(1480px, 96vw)'}
      className="cm-modal"
      destroyOnHidden
      title={
        <div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>
            Nội dung · {pageName}
          </div>
          <div style={{ fontSize: 13, fontWeight: 400, color: p.muted }}>
            Số liệu trọn đời của từng bài đăng trong {days} ngày qua, kể cả bài
            đăng tay. Bấm tiêu đề cột để sắp xếp, bấm dòng để xem giữ chân người
            xem.
          </div>
        </div>
      }
    >
      <div className="cm-toolbar">
        <Select
          aria-label="Trang"
          value={page ?? '__all'}
          onChange={(v) => setPage(v === '__all' ? null : v)}
          options={[
            { value: '__all', label: 'Tất cả trang' },
            ...pages.map((x) => ({ value: x.id, label: x.name })),
          ]}
          className="cm-f-page"
        />
        <div className="cm-f-days">
          <Segmented<'7' | '30'>
            label="Khoảng thời gian"
            value={days}
            onChange={setDays}
            options={[
              { value: '7', label: '7 ngày' },
              { value: '30', label: '30 ngày' },
            ]}
          />
        </div>
        <Select
          aria-label="Loại bài"
          value={kind}
          onChange={setKind}
          options={(['all', 'reel', 'video', 'photo', 'link', 'text'] as const)
            .filter((k) => k === 'all' || counts[k] > 0 || kind === k)
            .map((k) => ({
              value: k,
              label: `${k === 'all' ? 'Mọi loại' : KIND_LABEL[k]} (${counts[k]})`,
            }))}
          className="cm-f-kind"
        />
        <Select
          aria-label="Nguồn đăng"
          value={source}
          onChange={setSource}
          options={[
            { value: 'all', label: 'Tool + đăng tay' },
            { value: 'tool', label: 'Chỉ bài tool' },
            { value: 'manual', label: 'Chỉ bài đăng tay' },
          ]}
          className="cm-f-source"
        />
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Tìm theo nội dung bài"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="cm-f-search"
        />
        <Button
          icon={<DownloadOutlined />}
          disabled={rows.length === 0}
          onClick={() =>
            download(
              `noi-dung-${page ?? 'tat-ca'}-${days}ngay.csv`,
              toCsv(rows),
            )
          }
        >
          Xuất CSV
        </Button>
      </div>

      {content.isError && (
        <Alert type="error" showIcon title={content.error.message} />
      )}

      <Summary rows={rows} />

      <Table<ContentPost>
        className="cm-table"
        rowKey="id"
        size="middle"
        loading={content.isLoading}
        dataSource={rows}
        columns={columns}
        pagination={
          rows.length > 50
            ? { pageSize: 50, showSizeChanger: false, size: 'small' }
            : false
        }
        scroll={
          narrow
            ? { x: 'max-content' }
            : { x: 'max-content', y: 'calc(100vh - 400px)' }
        }
        sticky={!narrow}
        expandable={{
          expandedRowRender: (r) => <Detail r={r} />,
          expandRowByClick: true,
          columnWidth: 40,
        }}
        locale={{
          emptyText: content.isLoading
            ? 'Đang tải…'
            : all.length === 0
              ? `Chưa có bài nào trong ${days} ngày qua (hoặc chưa đồng bộ).`
              : 'Không có bài khớp bộ lọc.',
        }}
      />
    </Modal>
  )
}
