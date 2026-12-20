import {
  DeleteOutlined,
  FolderOpenOutlined,
  LeftOutlined,
  ReloadOutlined,
  RightOutlined,
  SearchOutlined,
  SettingOutlined,
} from '@ant-design/icons'
import {
  VIDEO_GROUPS,
  VIDEO_PAGE_SIZE,
  type VideoCard,
  type VideoFilters,
  type VideoGroup,
} from '@tap/shared'
import { Alert, Button, Checkbox } from 'antd'
import { type CSSProperties, useEffect, useState } from 'react'
import { formatVn } from '../../../shared/lib/time'
import {
  Accent,
  PageHeader,
  pillStyle,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { RecipientPage } from '../../../shared/ui/atoms/RecipientPage'
import { RemoveItemsModal } from '../../../shared/ui/molecules/RemoveItemsModal'
import { useInbox, useInboxActions, useInboxVideos } from '../inbox.api'
import { ApprovalSelect, canApprove } from './ApprovalSelect'
import { LibrarySettings, type SettingsSection } from './LibrarySettings'
import {
  canRegenerate,
  captionSources,
  duration,
  mediaNotice,
  VideoDetail,
  VideoStatus,
  videoCaption,
} from './VideoDetail'
import './video-library.css'

const GROUP_LABEL: Record<VideoGroup, string> = {
  processing: 'Đang xử lý',
  needs_caption: 'Cần caption',
  draft: 'Chờ duyệt / lưu kho',
  scheduled: 'Chờ đăng',
  published: 'Đã đăng',
  failed: 'Lỗi',
}
const GROUP_COLOR = {
  processing: 'sky',
  needs_caption: 'amber',
  draft: 'muted',
  scheduled: 'lilac',
  published: 'mint',
  failed: 'rose',
} as const

function Pagination({
  page,
  total,
  onChange,
}: {
  page: number
  total: number
  onChange: (page: number) => void
}) {
  const last = Math.ceil(total / VIDEO_PAGE_SIZE)
  const start = Math.max(2, Math.min(page - 1, last - 3))
  const pages = [1, start, start + 1, start + 2, last].filter(
    (n, i, a) => n <= last && a.indexOf(n) === i,
  )
  return (
    <footer>
      <span>
        {(page - 1) * VIDEO_PAGE_SIZE + 1}–
        {Math.min(page * VIDEO_PAGE_SIZE, total)} / {total} video · mới nhất
        trước
      </span>
      <nav aria-label="Phân trang video">
        <button
          type="button"
          aria-label="Trang trước"
          disabled={page === 1}
          onClick={() => onChange(page - 1)}
        >
          <LeftOutlined />
        </button>
        {pages.map((n, i) => (
          <span key={n}>
            {n - (pages[i - 1] ?? 0) > 1 && '…'}
            <button
              type="button"
              aria-label={`Trang ${n}`}
              aria-current={page === n ? 'page' : undefined}
              onClick={() => onChange(n)}
            >
              {n}
            </button>
          </span>
        ))}
        <button
          type="button"
          aria-label="Trang sau"
          disabled={page === last}
          onClick={() => onChange(page + 1)}
        >
          <RightOutlined />
        </button>
      </nav>
    </footer>
  )
}

const canRemove = (v: VideoCard) =>
  !['moving', 'analyzing', 'ready'].includes(v.status)
const showReason = (v: VideoCard) =>
  ['import_failed', 'failed', 'missed'].includes(v.status) && v.reason

function VideoTable({
  items,
  onOpen,
  checked,
  setChecked,
}: {
  items: VideoCard[]
  onOpen: (video: VideoCard) => void
  checked: string[]
  setChecked: (ids: string[]) => void
}) {
  const p = usePalette()
  const eligible = items.filter(canRemove)
  return (
    <table aria-label="Video trong kho">
      <thead>
        <tr>
          <th className="video-select">
            <Checkbox
              aria-label="Chọn tất cả video trên trang"
              disabled={!eligible.length}
              checked={
                eligible.length > 0 && checked.length === eligible.length
              }
              indeterminate={
                checked.length > 0 && checked.length < eligible.length
              }
              onChange={(e) =>
                setChecked(e.target.checked ? eligible.map((v) => v.id) : [])
              }
            />
          </th>
          <th>Video</th>
          <th>Caption</th>
          <th className="video-target">Trang nhận</th>
          <th>Trạng thái</th>
        </tr>
      </thead>
      <tbody>
        {items.map((video) => {
          const notice = mediaNotice(video)
          return (
            <tr
              key={video.id}
              onClick={(e) => {
                if (!(e.target as Element).closest('.video-select'))
                  onOpen(video)
              }}
            >
              <td className="video-select">
                <Checkbox
                  aria-label={`Chọn ${video.filename}`}
                  disabled={!canRemove(video)}
                  checked={checked.includes(video.id)}
                  onChange={(e) =>
                    setChecked(
                      e.target.checked
                        ? [...checked, video.id]
                        : checked.filter((id) => id !== video.id),
                    )
                  }
                />
              </td>
              <td>
                <button
                  type="button"
                  className="video-filename"
                  title={video.filename}
                >
                  {video.filename.length > 24 ? (
                    // Cắt ở giữa: tên tải về thường chỉ khác nhau ở phần đuôi.
                    <>
                      <span className="fn-head">
                        {video.filename.slice(0, -12)}
                      </span>
                      <span className="fn-tail">
                        {video.filename.slice(-12)}
                      </span>
                    </>
                  ) : (
                    video.filename
                  )}
                </button>
                <small>
                  {[
                    duration(video.durationSec),
                    formatVn(video.createdAt, 'DD/MM · HH:mm'),
                  ]
                    .filter(Boolean)
                    .join('  ·  ')}
                </small>
                {notice && <small style={{ color: p.amber }}>{notice}</small>}
              </td>
              <td>
                <div
                  className="video-caption"
                  style={{ color: video.caption ? p.text2 : p.muted }}
                >
                  {videoCaption(video)}
                </div>
                {showReason(video) ? (
                  <small style={{ color: p.rose }}>{video.reason}</small>
                ) : (
                  video.captionSource &&
                  video.captionSource !== 'gemini' && (
                    <small
                      style={{
                        color:
                          video.captionSource === 'filename'
                            ? p.amber
                            : p.muted,
                      }}
                    >
                      {video.captionSource === 'filename'
                        ? 'Caption tạm từ tên file'
                        : captionSources[video.captionSource]}
                    </small>
                  )
                )}
              </td>
              <td className="video-target">
                <RecipientPage name={video.pageName} />
              </td>
              <td>
                {canApprove(video) ? (
                  <ApprovalSelect video={video} />
                ) : (
                  <VideoStatus status={video.status} />
                )}
                {video.scheduledAt && (
                  <small>{formatVn(video.scheduledAt, 'DD/MM · HH:mm')}</small>
                )}
                <RightOutlined className="video-chevron" />
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

type BulkResult = { ok: number; failed: string[] }

export function VideoLibrary() {
  const p = usePalette()
  const inbox = useInbox(5000)
  const { open, removeVideos, regenerateCaption } = useInboxActions()
  const [checked, setChecked] = useState<string[]>([])
  const [removing, setRemoving] = useState<VideoCard[]>([])
  const [settings, setSettings] = useState<SettingsSection | null>(null)
  const [selected, setSelected] = useState<VideoCard | null>(null)
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null)
  const [bulkResult, setBulkResult] = useState<BulkResult | null>(null)
  const [filters, setFilters] = useState<VideoFilters>({
    page: 1,
    q: undefined,
  })
  const [search, setSearch] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => {
      const q = search.trim() || undefined
      setFilters((old) => (old.q === q ? old : { ...old, q, page: 1 }))
    }, 300)
    return () => clearTimeout(timer)
  }, [search])
  const list = useInboxVideos(filters)
  const { data } = list
  const marked = (data?.items ?? []).filter(
    (v) => checked.includes(v.id) && canRemove(v),
  )
  const regenerable = marked.filter(canRegenerate)
  useEffect(() => {
    setChecked((old) => {
      const next = old.filter((id) =>
        data?.items.some((v) => v.id === id && canRemove(v)),
      )
      return next.length === old.length ? old : next
    })
  }, [data])
  const { pageId, group, page } = filters
  const filtered = !!(pageId || group || filters.q)
  const counts = data?.counts
  const total = data?.total
  // Khi trạng thái đổi, video có thể rời tab đang lọc trước lúc đóng chi tiết.
  const currentRow = data?.items.find((item) => item.id === selected?.id)
  const detailFilters = { page: 1, q: undefined, id: selected?.id }
  const detail = useInboxVideos(detailFilters, !!selected && !currentRow)
  const currentVideo =
    currentRow ?? detail.data?.items.find((item) => item.id === selected?.id)
  useEffect(() => {
    if (currentVideo) setSelected(currentVideo)
  }, [currentVideo])
  useEffect(() => {
    if (
      total !== undefined &&
      page > 1 &&
      (page - 1) * VIDEO_PAGE_SIZE >= total
    ) {
      setFilters((old) => ({
        ...old,
        page: Math.max(1, Math.ceil(total / VIDEO_PAGE_SIZE)),
      }))
    }
  }, [total, page])
  const update = (patch: Partial<VideoFilters>) =>
    setFilters({ ...filters, page: 1, ...patch })
  const pending =
    inbox.data?.folders.reduce((n, f) => n + f.pendingFiles, 0) ?? 0

  const regenerateMarked = async () => {
    const targets = regenerable
    setBulkResult(null)
    setBulk({ done: 0, total: targets.length })
    const result: BulkResult = { ok: 0, failed: [] }
    // Lần lượt từng video: mỗi lần Gemini xem video mất vài chục giây.
    for (const [i, video] of targets.entries()) {
      try {
        await regenerateCaption.mutateAsync(video.id)
        result.ok++
      } catch (e) {
        result.failed.push(
          `${video.filename}: ${e instanceof Error ? e.message : 'lỗi'}`,
        )
      }
      setBulk({ done: i + 1, total: targets.length })
    }
    setBulk(null)
    setBulkResult(result)
    setChecked([])
  }

  const variables = {
    '--video-panel': p.panel,
    '--video-muted': p.muted,
    '--video-line': p.rowLine,
    '--video-border': p.inputBorder,
    '--video-hover': p.sel,
    '--video-accent': p.accentText,
    '--video-active': p.accent,
    '--video-on-active': p.onAccent,
  } as CSSProperties
  const tabStyle = (active: boolean): CSSProperties => ({
    height: 40,
    padding: '0 16px',
    borderRadius: 999,
    border: active ? 0 : `1px solid ${p.inputBorder}`,
    background: active ? p.text : 'transparent',
    color: active ? p.bg : p.text,
    fontWeight: 600,
    fontSize: 14,
    fontFamily: 'inherit',
    cursor: 'pointer',
  })
  return (
    <div className="video-library" style={variables}>
      <PageHeader
        eyebrow="05 · Video"
        title={
          <span style={{ fontSize: 'clamp(36px, 7cqi, 64px)' }}>
            Kho nội dung<Accent>.</Accent>
          </span>
        }
        actions={
          <>
            <button
              type="button"
              style={{
                ...pillStyle(p, 'outline'),
                padding: '0 clamp(12px, 3cqi, 20px)',
              }}
              onClick={() => setSettings('content')}
            >
              <SettingOutlined />
              Thiết lập
            </button>
            <button
              type="button"
              style={{
                ...pillStyle(p, 'primary'),
                padding: '0 clamp(12px, 3cqi, 20px)',
              }}
              disabled={open.isPending}
              onClick={() => open.mutate()}
            >
              <FolderOpenOutlined />
              Mở thư mục nhập
            </button>
          </>
        }
      />
      {inbox.data && (
        <div className="video-inbox">
          <span>Thả MP4 / MOV vào</span>
          <code>{inbox.data.dir}</code>
          {pending > 0 && (
            <strong style={{ color: p.amber }}>
              {pending} file đang chờ nhập
            </strong>
          )}
          <button
            type="button"
            className="video-inbox-log"
            onClick={() => setSettings('inbox')}
          >
            Nhật ký nhập ›
          </button>
        </div>
      )}
      {open.isError && (
        <Alert
          showIcon
          type="error"
          title="Không mở được thư mục nhập. Kiểm tra đường dẫn trong Thiết lập."
        />
      )}
      {inbox.isError && (
        <Alert showIcon type="warning" title="Không tải được thư mục nhập." />
      )}
      <nav aria-label="Lọc theo trạng thái" className="video-tabs">
        <button
          type="button"
          aria-pressed={!group}
          style={tabStyle(!group)}
          onClick={() => update({ group: undefined })}
        >
          Tất cả {counts && <span style={{ opacity: 0.7 }}>{counts.all}</span>}
        </button>
        {VIDEO_GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={group === g}
            style={tabStyle(group === g)}
            onClick={() => update({ group: g })}
          >
            {GROUP_LABEL[g]}{' '}
            {counts && (
              <span
                style={{ color: group === g ? undefined : p[GROUP_COLOR[g]] }}
              >
                {counts[g]}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="video-filters">
        <label>
          <SearchOutlined />
          <input
            type="search"
            placeholder="Tìm tên file hoặc caption"
            aria-label="Tìm tên file hoặc caption"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          aria-label="Trang nhận"
          value={pageId ?? ''}
          onChange={(e) => update({ pageId: e.target.value || undefined })}
        >
          <option value="">Tất cả trang</option>
          {(data?.pages ?? []).map((pg) => (
            <option key={pg.id} value={pg.id}>
              {pg.name}
            </option>
          ))}
        </select>
        {filtered && (
          <button
            type="button"
            className="video-clear"
            onClick={() => {
              setSearch('')
              setFilters({ page: 1, q: undefined })
            }}
          >
            Xóa bộ lọc
          </button>
        )}
      </div>
      {list.isError && (
        <Alert
          type="warning"
          showIcon
          title="Không tải được danh sách video."
          action={<Button onClick={() => void list.refetch()}>Thử lại</Button>}
        />
      )}
      {bulk && (
        <Alert
          type="info"
          showIcon
          title={`Gemini đang viết caption ${bulk.done + 1}/${bulk.total}… Giữ trang này mở.`}
        />
      )}
      {bulkResult && (
        <Alert
          type={bulkResult.failed.length ? 'warning' : 'success'}
          showIcon
          closable={{ onClose: () => setBulkResult(null) }}
          title={`Đã tạo lại caption cho ${bulkResult.ok} video.${
            bulkResult.failed.length
              ? ` ${bulkResult.failed.length} video lỗi.`
              : ''
          }`}
          description={
            bulkResult.failed.length ? (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {bulkResult.failed.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            ) : undefined
          }
        />
      )}
      {marked.length > 0 && !bulk && (
        <div
          className="video-bulk"
          role="toolbar"
          aria-label="Thao tác với video đã chọn"
        >
          <strong>Đã chọn {marked.length} video</strong>
          {regenerable.length > 0 && (
            <Button
              icon={<ReloadOutlined aria-hidden />}
              onClick={() => void regenerateMarked()}
            >
              Tạo lại caption AI ({regenerable.length})
            </Button>
          )}
          <Button
            danger
            type="primary"
            icon={<DeleteOutlined aria-hidden />}
            onClick={() => setRemoving(marked)}
          >
            Xóa khỏi kho ({marked.length})
          </Button>
          <Button onClick={() => setChecked([])}>Bỏ chọn</Button>
        </div>
      )}
      {list.isLoading && <div role="status">Đang tải video…</div>}
      {data &&
        (data.total > 0 ? (
          <section className="video-list">
            <VideoTable
              items={data.items}
              onOpen={setSelected}
              checked={marked.map((v) => v.id)}
              setChecked={setChecked}
            />
            <Pagination
              total={data.total}
              page={page}
              onChange={(n) => {
                update({ page: n })
                document
                  .querySelector('.video-tabs')
                  ?.scrollIntoView?.({ block: 'start' })
              }}
            />
          </section>
        ) : (
          <section className="video-empty">
            {filtered ? (
              <strong>Không tìm thấy video phù hợp.</strong>
            ) : (
              <>
                <strong>Kho chưa có video</strong>
                <p>
                  Thả MP4 hoặc MOV vào thư mục gốc để lưu video. Thả vào thư mục
                  trang để tạo bài.
                </p>
              </>
            )}
          </section>
        ))}
      {selected && (
        <VideoDetail
          video={selected}
          onClose={() => setSelected(null)}
          onRemove={
            canRemove(selected) ? () => setRemoving([selected]) : undefined
          }
        />
      )}
      {removing.length > 0 && (
        <RemoveItemsModal
          noun="video"
          items={removing.map((v) => ({
            id: v.id,
            name: `${v.filename} · ${v.pageName ?? v.folder}`,
          }))}
          skipReason="Video đang xử lý hoặc đã xóa sẽ được bỏ qua."
          onRemove={(ids) => removeVideos.mutateAsync(ids)}
          onClose={(done) => {
            setRemoving([])
            if (done) {
              setChecked([])
              setSelected(null)
            }
          }}
        >
          Xóa video khỏi Kho nội dung. File trên ổ đĩa và bài trong Hàng đợi vẫn
          được giữ. Nếu muốn dừng lịch đăng, hãy hủy bài trong Hàng đợi.
        </RemoveItemsModal>
      )}
      <LibrarySettings
        section={settings}
        onSection={setSettings}
        onClose={() => setSettings(null)}
      />
    </div>
  )
}
