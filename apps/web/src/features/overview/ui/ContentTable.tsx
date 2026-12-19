import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DownloadOutlined,
  ExportOutlined,
  InfoCircleOutlined,
  SearchOutlined,
  TableOutlined,
} from '@ant-design/icons'
import type { ContentPost } from '@tap/shared'
import { Button, Checkbox, Input, Popover, Select, Table, Tooltip } from 'antd'
import type { ColumnsType, SortOrder } from 'antd/es/table/interface'
import { type ReactNode, useMemo, useState } from 'react'
import { formatVn } from '../../../shared/lib/time'
import { usePalette } from '../../../shared/ui/atoms/design'
import { fmt, fmtDuration } from './charts'
import { PostDetail } from './PostDetail'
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
const engagementRate = (r: ContentPost) =>
  r.viewers ? (engagement(r) / r.viewers) * 100 : null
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
      <span style={{ whiteSpace: 'normal', display: 'inline-block' }}>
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
  csvTitle?: string
  width?: number
}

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

/** Cột như "Thư viện nội dung" của Facebook, cùng thứ tự. */
const FB_METRICS: Metric[] = [
  {
    key: 'views',
    title: 'Lượt xem',
    hint: 'Số lần bài hiện trên màn hình người xem (kể cả xem lại).',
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
    title: 'Lượt tương tác',
    hint: 'Cảm xúc + bình luận + chia sẻ.',
    get: engagement,
  },
  {
    key: 'follows',
    title: 'Lượt theo dõi',
    hint: 'Số người bấm theo dõi trang nhờ video này (Facebook chỉ trả cho video/reel).',
    get: (r) => r.followsGained,
  },
  {
    key: 'comments',
    title: 'Bình luận',
    hint: 'Tổng số bình luận (kể cả trả lời).',
    get: (r) => r.comments,
  },
  {
    key: 'viewTime',
    title: 'Thời gian xem',
    hint: 'Tổng thời gian mọi người đã xem video này.',
    get: (r) => r.viewTimeMs,
    show: (r) => fmtDuration(r.viewTimeMs),
    width: 130,
  },
  {
    key: 'avgWatch',
    title: 'Thời gian xem trung bình',
    hint: 'Thời gian xem trung bình mỗi lượt phát.',
    get: (r) => r.avgWatchMs,
    show: (r) => fmtDuration(r.avgWatchMs),
    width: 130,
  },
  {
    key: 'v3',
    title: 'Lượt xem tối thiểu 3 giây',
    csvTitle: 'Lượt xem tối thiểu 3 giây (≈ là ước tính khi Facebook chưa trả)',
    hint: 'Số lượt xem từ 3 giây trở lên (hoặc gần hết video nếu video ngắn hơn) do Facebook trả về. Khi Facebook chưa trả, tool ước tính từ biểu đồ giữ chân (dấu ≈).',
    get: (r) => r.views3s ?? r.est3s,
    show: (r) => estimated(r.views3s, r.est3s),
  },
  {
    key: 'v60',
    title: 'Lượt xem tối thiểu 1 phút',
    csvTitle: 'Lượt xem tối thiểu 1 phút (≈ là ước tính khi Facebook chưa trả)',
    hint: 'Số lượt xem từ 1 phút trở lên do Facebook trả về, cho cả reel và video. Khi Facebook chưa trả, tool ước tính từ biểu đồ giữ chân (dấu ≈).',
    get: (r) => r.views60s ?? r.est60s,
    show: (r) => estimated(r.views60s, r.est60s),
  },
]

/** Cột riêng của tool, bật trong nút "Cột". */
const EXTRA_METRICS: Metric[] = [
  {
    key: 'rate',
    title: 'Tỉ lệ tương tác',
    hint: 'Tương tác ÷ người xem.',
    get: engagementRate,
    show: (r) => pct(engagementRate(r)),
  },
  {
    key: 'distribution',
    title: 'Phân phối',
    hint: 'Tool tự tính: lượt xem của bài ÷ trung vị lượt xem các bài cùng trang, cùng loại trong 30 ngày. Cần ít nhất 3 bài cùng loại.',
    get: (r) => r.distribution,
    show: (r) => <Distribution value={r.distribution} />,
  },
  {
    key: 'completion',
    title: 'Xem tới cuối',
    hint: 'Tỉ lệ người còn xem ở giây cuối video (từ biểu đồ giữ chân).',
    get: completion,
    show: (r) => pct(completion(r)),
  },
  {
    key: 'reactions',
    title: 'Cảm xúc',
    hint: 'Thích, yêu thích, haha… cộng lại.',
    get: (r) => r.reactions,
  },
  {
    key: 'shares',
    title: 'Lượt chia sẻ',
    hint: 'Số lần bài được chia sẻ.',
    get: (r) => r.shares,
  },
  {
    key: 'clicks',
    title: 'Lượt click',
    hint: 'Số lần bấm vào bài (post_clicks).',
    get: (r) => r.clicks,
  },
  {
    key: 'plays',
    title: 'Lượt phát',
    hint: 'Số lần video/reel bắt đầu phát (không tính phát lại).',
    get: (r) => r.plays,
  },
  {
    key: 'replays',
    title: 'Phát lại',
    hint: 'Số lần reel được xem lại ngay sau khi xem hết.',
    get: (r) => r.replays,
  },
]

const COLS_KEY = 'content-table-extra-cols'
function loadExtra(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLS_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

function toCsv(rows: ContentPost[], metrics: Metric[]): string {
  const head = [
    'Ngày đăng',
    'Loại',
    'Người đăng',
    'Nội dung',
    'Liên kết',
    ...metrics.map((m) => m.csvTitle ?? m.title),
  ]
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }
  const lines = rows.map((r) =>
    [
      formatVn(r.createdTime, 'YYYY-MM-DD HH:mm'),
      KIND_LABEL[r.kind],
      r.byTool ? 'Tool' : 'Đăng tay',
      r.message ?? '',
      r.permalink ?? '',
      ...metrics.map((m) => {
        const v = m.get(r)
        return v == null ? '' : Math.round(v * 100) / 100
      }),
    ]
      .map(esc)
      .join(','),
  )
  return `\uFEFF${[head.join(','), ...lines].join('\n')}`
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/** Bảng "Bài của trang" như Thư viện nội dung của Facebook; mở dòng ra chi tiết bài. */
export function ContentTable({
  rows: all,
  loading,
  days,
  fileName = 'noi-dung',
}: {
  rows: ContentPost[]
  loading: boolean
  days: number
  fileName?: string
}) {
  const p = usePalette()
  const [kind, setKind] = useState<KindFilter>('all')
  const [source, setSource] = useState<Source>('all')
  const [q, setQ] = useState('')
  const [extra, setExtra] = useState<string[]>(loadExtra)
  const narrow =
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 600px)').matches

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

  const metrics = [
    ...FB_METRICS,
    ...EXTRA_METRICS.filter((m) => extra.includes(m.key)),
  ]
  const pickExtra = (keys: string[]) => {
    setExtra(keys)
    try {
      localStorage.setItem(COLS_KEY, JSON.stringify(keys))
    } catch {
      // Trình duyệt chặn lưu: chỉ mất lựa chọn khi tải lại trang.
    }
  }

  const columns: ColumnsType<ContentPost> = [
    {
      key: 'post',
      title: 'Bản xem trước',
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
    ...metrics.map((m): ColumnsType<ContentPost>[number] => ({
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

  const chooser = (
    <Checkbox.Group
      value={extra}
      onChange={(v) => pickExtra(v as string[])}
      style={{ display: 'grid', gap: 8 }}
      options={EXTRA_METRICS.map((m) => ({ value: m.key, label: m.title }))}
    />
  )

  return (
    <div>
      <div className="cm-toolbar">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Tìm kiếm bài viết"
          aria-label="Tìm kiếm bài viết"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="cm-f-search"
        />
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
          aria-label="Người đăng"
          value={source}
          onChange={setSource}
          options={[
            { value: 'all', label: 'Tool + đăng tay' },
            { value: 'tool', label: 'Chỉ bài tool' },
            { value: 'manual', label: 'Chỉ bài đăng tay' },
          ]}
          className="cm-f-source"
        />
        <Popover
          trigger="click"
          title="Thêm cột của tool"
          content={chooser}
          placement="bottomLeft"
        >
          <Button icon={<TableOutlined />}>Cột</Button>
        </Popover>
        <Button
          icon={<DownloadOutlined />}
          disabled={rows.length === 0}
          onClick={() =>
            download(`${fileName}-${days}ngay.csv`, toCsv(rows, metrics))
          }
        >
          Xuất dữ liệu
        </Button>
      </div>

      <Table<ContentPost>
        className="cm-table"
        rowKey="id"
        size="middle"
        loading={loading}
        dataSource={rows}
        columns={columns}
        pagination={
          rows.length > 50
            ? { pageSize: 50, showSizeChanger: false, size: 'small' }
            : false
        }
        scroll={{ x: 'max-content' }}
        expandable={{
          expandedRowRender: (r) => <PostDetail r={r} />,
          expandRowByClick: true,
          columnWidth: 40,
        }}
        locale={{
          emptyText: loading
            ? 'Đang tải…'
            : all.length === 0
              ? days === 1
                ? 'Chưa có bài nào hôm nay (hoặc chưa đồng bộ).'
                : `Chưa có bài nào trong ${days} ngày qua (hoặc chưa đồng bộ).`
              : 'Không có bài khớp bộ lọc.',
        }}
      />
    </div>
  )
}
