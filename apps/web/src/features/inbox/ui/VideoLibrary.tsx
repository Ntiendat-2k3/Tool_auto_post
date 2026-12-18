import {
  FolderOpenOutlined,
  LeftOutlined,
  RightOutlined,
  SearchOutlined,
  SettingOutlined,
} from '@ant-design/icons'
import {
  VIDEO_PAGE_SIZE,
  VIDEO_SOURCES,
  VIDEO_STATUSES,
  type VideoCard,
  type VideoFilters,
} from '@tap/shared'
import { Alert, Button } from 'antd'
import { type CSSProperties, useEffect, useState } from 'react'
import { formatVn } from '../../../shared/lib/time'
import {
  Accent,
  PageHeader,
  pillStyle,
  usePalette,
} from '../../../shared/ui/atoms/design'
import { useInbox, useInboxActions, useInboxVideos } from '../inbox.api'
import { LibrarySettings } from './LibrarySettings'
import {
  captionSources,
  duration,
  mediaNotice,
  VideoDetail,
  VideoStatus,
  videoCaption,
  videoStatus,
} from './VideoDetail'
import './video-library.css'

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
        {Math.min(page * VIDEO_PAGE_SIZE, total)} / {total} video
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

function VideoTable({
  items,
  onOpen,
}: {
  items: VideoCard[]
  onOpen: (video: VideoCard) => void
}) {
  const p = usePalette()
  return (
    <table aria-label="Video trong kho">
      <thead>
        <tr>
          <th>Tên video</th>
          <th>Caption</th>
          <th className="video-target">Trang nhận</th>
          <th>Trạng thái</th>
        </tr>
      </thead>
      <tbody>
        {items.map((video) => {
          const notice = mediaNotice(video)
          return (
            <tr key={video.id} onClick={() => onOpen(video)}>
              <td>
                <button
                  type="button"
                  className="video-filename"
                  title={video.filename}
                >
                  {video.filename}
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
                {video.captionSource && (
                  <small
                    style={{
                      color:
                        video.captionSource === 'gemini'
                          ? p.lilac
                          : video.captionSource === 'filename'
                            ? p.amber
                            : p.muted,
                    }}
                  >
                    {captionSources[video.captionSource]}
                  </small>
                )}
              </td>
              <td className="video-target">
                <div title={video.pageName ?? ''}>
                  {video.pageName || 'Chưa chọn'}
                </div>
                <small title={video.folder}>{video.folder}</small>
              </td>
              <td>
                <VideoStatus status={video.status} />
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

export function VideoLibrary() {
  const p = usePalette()
  const inbox = useInbox()
  const { open } = useInboxActions()
  const [settings, setSettings] = useState(false)
  const [selected, setSelected] = useState<VideoCard | null>(null)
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
  const { folder, source, status, page } = filters
  const filtered = !!(folder || source || status || filters.q)
  const counts = data?.counts
  const total = data?.total
  // Khi trạng thái đổi, video có thể rời trang đang lọc trước lúc đóng chi tiết.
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
              onClick={() => setSettings(true)}
            >
              <SettingOutlined />
              Thiết lập kho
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
              Mở inbox
            </button>
          </>
        }
      />
      {inbox.data && (
        <div className="video-inbox">
          Thư mục nhập <code>{inbox.data.dir}</code>
        </div>
      )}
      {open.isError && (
        <Alert
          showIcon
          type="error"
          title="Không mở được thư mục nhập. Kiểm tra đường dẫn trong Thiết lập kho."
        />
      )}
      {inbox.isError && (
        <Alert showIcon type="warning" title="Không tải được thư mục nhập." />
      )}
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
          aria-label="Thư mục nguồn"
          value={folder ?? ''}
          onChange={(e) => update({ folder: e.target.value || undefined })}
        >
          <option value="">Tất cả thư mục</option>
          {(data?.folders ?? (folder ? [folder] : [])).map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <select
          aria-label="Trạng thái"
          value={status ?? ''}
          onChange={(e) =>
            update({ status: VIDEO_STATUSES.find((s) => s === e.target.value) })
          }
        >
          <option value="">Mọi trạng thái</option>
          {VIDEO_STATUSES.map((s) => (
            <option key={s} value={s}>
              {videoStatus[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Nguồn caption"
          value={source ?? ''}
          onChange={(e) =>
            update({ source: VIDEO_SOURCES.find((s) => s === e.target.value) })
          }
        >
          <option value="">Nguồn caption</option>
          {VIDEO_SOURCES.map((s) => (
            <option key={s} value={s}>
              {captionSources[s]}
            </option>
          ))}
        </select>
      </div>
      {list.isError && (
        <Alert
          type="warning"
          showIcon
          title="Không tải được danh sách video."
          action={<Button onClick={() => void list.refetch()}>Thử lại</Button>}
        />
      )}
      <div className="video-summary">
        {counts && (
          <>
            <strong style={{ color: p.text }}>{total} video</strong>
            <span>
              {counts.analyzing} đang xử lý · {counts.filename} dùng tên file ·{' '}
              {counts.failed} lỗi
            </span>
          </>
        )}
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setSearch('')
              setFilters({ page: 1, q: undefined })
            }}
          >
            Xóa bộ lọc
          </button>
        )}
        <span style={{ marginLeft: 'auto' }}>Mới nhất trước</span>
      </div>
      {list.isLoading && <div role="status">Đang tải video…</div>}
      {data &&
        (data.total > 0 ? (
          <section className="video-list">
            <VideoTable items={data.items} onOpen={setSelected} />
            <Pagination
              total={data.total}
              page={page}
              onChange={(n) => {
                update({ page: n })
                document
                  .querySelector('.video-filters')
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
                  trang hoặc nhóm để tạo bài.
                </p>
              </>
            )}
          </section>
        ))}
      {selected && (
        <VideoDetail video={selected} onClose={() => setSelected(null)} />
      )}
      <LibrarySettings open={settings} onClose={() => setSettings(false)} />
    </div>
  )
}
