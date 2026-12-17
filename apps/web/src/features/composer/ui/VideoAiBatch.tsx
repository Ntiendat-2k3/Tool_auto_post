import { useQueryClient } from '@tanstack/react-query'
import type { PageDto, PlannedTarget, PostDraft } from '@tap/shared'
import { Alert, Button, Input, Progress, Tag } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { formatVn } from '../../../shared/lib/time'
import { panelStyle, usePalette } from '../../../shared/ui/atoms/design'
import { useCaptionAiStatus } from '../../settings/settings.api'
import {
  createPost,
  generateVideoCaption,
  previewPost,
  uploadMedia,
} from '../composer.api'

type Row = {
  id: string
  file: File
  mediaId?: string
  caption: string
  warnings: string[]
  error?: string
  phase?: string
  scheduled?: PlannedTarget[]
  uncertain?: boolean
  retryAction?: Action
}

function Clip({ file }: { file: File }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!URL.createObjectURL) return
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return src ? (
    // biome-ignore lint/a11y/useMediaCaption: local preview of the original file, no subtitle file supplied
    <video
      controls
      preload="none"
      src={src}
      aria-label={file.name}
      style={{
        width: 180,
        maxWidth: '100%',
        height: 130,
        borderRadius: 8,
        background: '#161719',
      }}
    ></video>
  ) : null
}

const maxBatch = 100
const maxLength = 2200
const startValue = () =>
  formatVn(new Date(Date.now() + 3600000).toISOString(), 'YYYY-MM-DDTHH:mm')
type Action = 'generate' | 'schedule' | 'retry' | 'rewrite'
export function VideoAiBatch({
  pages,
  onPendingChange,
}: {
  pages: PageDto[]
  onPendingChange: (pending: boolean) => void
}) {
  const p = usePalette()
  const qc = useQueryClient()
  const status = useCaptionAiStatus()
  const [rows, setRows] = useState<Row[]>([])
  const [kind, setKind] = useState<'video' | 'reel'>('video')
  const [prompt, setPrompt] = useState('')
  const [tags, setTags] = useState(true)
  const [auto, setAuto] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [start, setStart] = useState(startValue)
  const [gap, setGap] = useState('30')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const stop = useRef(false)
  const active = pages.filter((page) => page.status === 'active')
  const pageIds = selected.filter((id) => active.some((page) => page.id === id))
  const scheduled = rows.filter((row) => row.scheduled).length
  const pending = rows.filter(
    (row) =>
      !row.caption.trim() &&
      !row.error &&
      !row.scheduled &&
      !row.uncertain &&
      !row.error,
  )
  const ready = rows.filter(
    (row) =>
      row.mediaId &&
      row.caption.trim() &&
      !row.scheduled &&
      !row.uncertain &&
      !row.error,
  )
  const first = Date.parse(`${start}:00+07:00`)
  const interval = Number(gap)
  const validTime =
    Number.isFinite(first) &&
    Number.isInteger(interval) &&
    interval >= 1 &&
    interval <= 1440
  const timeFor = (index: number) => new Date(first + index * interval * 60000)
  const canPlan = validTime && pageIds.length > 0
  const patch = (id: string, values: Partial<Row>) =>
    setRows((current) =>
      current.map((r) => (r.id === id ? { ...r, ...values } : r)),
    )

  useEffect(() => {
    stop.current = false
    return () => {
      stop.current = true
    }
  }, [])
  const hasPending = busy || scheduled < rows.length
  useEffect(() => {
    onPendingChange(hasPending)
  }, [hasPending, onPendingChange])

  function pick(files: File[]) {
    setError('')
    if (files.length + rows.length > maxBatch) {
      setError('Mỗi đợt tối đa 100 video. Hãy chọn ít tệp hơn.')
      return
    }
    setRows((current) => [
      ...current,
      ...files.map((file) => ({
        id: crypto.randomUUID(),
        file,
        caption: '',
        warnings: [],
      })),
    ])
  }

  async function run(action: Action, items: Row[]) {
    if (busy || !items.length) return
    const plan = action === 'schedule' || (auto && action !== 'rewrite')
    if (plan && !canPlan) {
      setError('Chọn trang, giờ bắt đầu và khoảng cách từ 1 đến 1440 phút.')
      return
    }
    setBusy(true)
    stop.current = false
    setError('')
    try {
      for (const row of items) {
        if (stop.current) break
        if (row.scheduled || row.uncertain) continue
        let creating = false
        let retryAction: Action =
          action === 'rewrite'
            ? 'rewrite'
            : action === 'schedule'
              ? 'schedule'
              : 'retry'
        try {
          const index = rows.findIndex((r) => r.id === row.id)
          const at = timeFor(index)
          if (plan && at.getTime() <= Date.now())
            throw new Error('Giờ đăng đã qua. Chọn lại giờ bắt đầu.')
          let mediaId = row.mediaId
          let caption = row.caption.trim()
          if (!mediaId) {
            patch(row.id, { phase: 'Đang tải lên…', error: undefined })
            const uploaded = await uploadMedia(row.file, kind)
            mediaId = uploaded.id
            patch(row.id, { mediaId, warnings: uploaded.warnings })
          }
          if (stop.current) break
          if (action !== 'schedule' && (!caption || action === 'rewrite')) {
            patch(row.id, { phase: 'Gemini đang xem video…', error: undefined })
            const result = await generateVideoCaption({
              mediaId,
              prompt,
              generateHashtags: tags,
            })
            if (result.mediaId !== mediaId)
              throw new Error('Caption không khớp với video.')
            caption = result.text.trim()
            patch(row.id, { caption })
          }
          if (!plan || stop.current) continue
          retryAction = 'schedule'
          if (at.getTime() <= Date.now())
            throw new Error(
              'Giờ đăng đã qua trong lúc phân tích. Hãy chọn lại giờ đăng.',
            )
          if (!caption || caption.length > maxLength)
            throw new Error('Kiểm tra lại độ dài caption.')
          patch(row.id, { phase: 'Đang lên lịch…', error: undefined })
          const draft: PostDraft = {
            kind,
            content: caption,
            mediaIds: [mediaId],
            pageIds,
            schedule: { mode: 'at', at: at.toISOString() },
          }
          const targets = await previewPost(draft)
          if (stop.current) break
          if (
            targets.length !== pageIds.length ||
            pageIds.some((id) => !targets.some((t) => t.pageId === id))
          )
            throw new Error('Lịch trả về không khớp các trang đã chọn.')
          creating = true
          await createPost({ ...draft, targets })
          patch(row.id, { scheduled: targets })
        } catch (e) {
          const message =
            e instanceof Error ? e.message : 'Không thể xử lý video.'
          patch(row.id, {
            error: creating
              ? 'Kiểm tra Hàng đợi trước khi tạo lại để tránh đăng trùng. ' +
                message
              : message,
            uncertain: creating,
            retryAction,
          })
        } finally {
          patch(row.id, { phase: undefined })
        }
      }
    } finally {
      setBusy(false)
      if (plan) void qc.invalidateQueries({ queryKey: ['targets'] })
    }
  }

  const grid = {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: 14,
    alignItems: 'center',
  }
  const control = {
    padding: '9px 12px',
    borderRadius: 8,
    background: p.panel,
    color: p.text,
    border: `1px solid ${p.lineStrong}`,
    font: 'inherit',
  }
  const configured = status.data?.ready === true
  return (
    <section
      aria-label="Video AI"
      style={{ ...panelStyle(p), display: 'grid', gap: 18, minWidth: 0 }}
    >
      <div>
        <h2 style={{ margin: '0 0 6px' }}>
          Video AI <Tag>{status.data?.model ?? 'Gemini'}</Tag>
        </h2>
        <div style={{ color: p.muted }}>
          Mỗi video tạo một bài riêng. Giữ tab này mở trong lúc xử lý. Khi bắt
          đầu tạo caption, video và âm thanh sẽ được gửi tới Gemini và có thể
          phát sinh phí API.
        </div>
      </div>
      {!configured && !status.isLoading && (
        <Alert
          type="warning"
          message={
            status.error
              ? 'Không kiểm tra được cấu hình Gemini.'
              : 'Cần lưu khóa Gemini trong Cài đặt → Gemini AI.'
          }
        />
      )}
      <div style={grid}>
        <label>
          Loại bài{' '}
          <select
            style={control}
            value={kind}
            disabled={busy || rows.length > 0}
            onChange={(e) =>
              setKind(e.target.value === 'reel' ? 'reel' : 'video')
            }
          >
            <option value="video">Video</option>
            <option value="reel">Reel</option>
          </select>
        </label>
        <label style={{ ...control, flex: '1 1 260px', minWidth: 0 }}>
          Chọn video{' '}
          <input
            style={{ maxWidth: '100%' }}
            type="file"
            multiple
            disabled={busy || scheduled > 0}
            accept={kind === 'video' ? '.mp4,.mov' : '.mp4'}
            onChange={(e) => {
              pick(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
        </label>
        <small>
          {kind === 'video' ? 'MP4 hoặc MOV' : 'MP4 dọc 9:16, 3–90 giây'} · Tối
          đa 1 GB/tệp · {rows.length}/100
        </small>
      </div>
      <Input
        aria-label="Yêu cầu viết caption"
        maxLength={1000}
        disabled={busy}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Yêu cầu tùy chọn, ví dụ viết vui vẻ, ngắn gọn, kết thúc bằng câu hỏi"
      />
      <div style={grid}>
        <label>
          <input
            type="checkbox"
            checked={tags}
            disabled={busy}
            onChange={(e) => setTags(e.target.checked)}
          />{' '}
          Thêm hashtag
        </label>
        <label>
          <input
            type="checkbox"
            checked={auto}
            disabled={busy}
            onChange={(e) => setAuto(e.target.checked)}
          />{' '}
          Tự lên lịch ngay khi từng video có caption
        </label>
      </div>
      <div
        style={{ ...grid, borderTop: `1px solid ${p.rowLine}`, paddingTop: 16 }}
      >
        <strong>Trang đăng</strong>
        {!active.length && <span>Chưa có trang hoạt động</span>}
        {active.map((page) => (
          <label key={page.id}>
            <input
              type="checkbox"
              checked={selected.includes(page.id)}
              disabled={busy}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, page.id]
                    : selected.filter((id) => id !== page.id),
                )
              }
            />{' '}
            {page.name}
          </label>
        ))}
      </div>
      <div style={grid}>
        <label>
          Bắt đầu (giờ Việt Nam){' '}
          <input
            style={control}
            type="datetime-local"
            value={start}
            disabled={busy}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          Cách nhau (phút){' '}
          <input
            style={{ ...control, width: 82 }}
            type="number"
            min={1}
            max={1440}
            value={gap}
            disabled={busy}
            onChange={(e) => setGap(e.target.value)}
          />
        </label>
      </div>
      <small>
        Giờ dự kiến dành cho trang đầu tiên. Các trang tiếp theo dùng khoảng
        giãn cách trong Cài đặt. Video lỗi giữ vị trí trong lịch.
      </small>
      {auto && (
        <Alert
          type="warning"
          message="Chế độ tự động sẽ tạo bài thật trên các trang đã chọn theo lịch mà không chờ duyệt caption."
        />
      )}
      {error && <Alert type="error" message={error} />}
      <div style={grid}>
        <Button
          type="primary"
          disabled={
            busy || !configured || !pending.length || (auto && !canPlan)
          }
          onClick={() => void run('generate', pending)}
        >
          {auto ? 'Tạo caption và lên lịch' : 'Tạo caption'}
        </Button>
        <Button
          disabled={!canPlan || busy || !ready.length}
          onClick={() => void run('schedule', ready)}
        >
          Lên lịch {ready.length} video
        </Button>
        {busy ? (
          <Button
            onClick={() => {
              stop.current = true
            }}
          >
            Dừng sau bước hiện tại
          </Button>
        ) : (
          rows.length > 0 && (
            <Button
              onClick={() => {
                if (
                  scheduled === rows.length ||
                  window.confirm(
                    'Xóa danh sách và các bản nháp? Bài đã lên lịch vẫn được giữ.',
                  )
                ) {
                  setRows([])
                  setAuto(false)
                  setStart(startValue())
                  setError('')
                }
              }}
            >
              Làm mới
            </Button>
          )
        )}
      </div>
      {rows.length > 0 && (
        <div aria-live="polite">
          {scheduled}/{rows.length} đã lên lịch · {ready.length} chờ duyệt ·{' '}
          {rows.filter((r) => r.error).length} lỗi
          <Progress
            showInfo={false}
            percent={Math.round(
              (100 * rows.filter((r) => r.caption || r.error).length) /
                rows.length,
            )}
          />
        </div>
      )}
      {rows.map((row, i) => (
        <article
          key={row.id}
          style={{
            ...grid,
            borderTop: `1px solid ${p.rowLine}`,
            paddingTop: 18,
          }}
        >
          <Clip file={row.file} />
          <div
            style={{ flex: '1 1 300px', minWidth: 0, display: 'grid', gap: 8 }}
          >
            <div style={{ ...grid, overflowWrap: 'anywhere' }}>
              <strong>
                {i + 1}. {row.file.name}
              </strong>
              {row.scheduled ? (
                <Tag color="green">Đã lên lịch</Tag>
              ) : (
                validTime && <small>{formatVn(timeFor(i).toISOString())}</small>
              )}
              {row.phase && <Tag color="blue">{row.phase}</Tag>}
            </div>
            {row.scheduled?.map((t) => (
              <small key={t.pageId}>
                {pages.find((page) => page.id === t.pageId)?.name ?? t.pageId} ·{' '}
                {formatVn(t.scheduledAt)}
              </small>
            ))}
            {row.warnings.map((w) => (
              <div key={w} style={{ color: p.amber }}>
                {w}
              </div>
            ))}
            {row.error && (
              <div role="alert" style={{ color: p.rose }}>
                {row.error}
              </div>
            )}
            {row.mediaId && (
              <Input.TextArea
                aria-label={`Caption ${row.file.name}`}
                rows={3}
                maxLength={maxLength}
                value={row.caption}
                disabled={busy || !!row.scheduled || row.uncertain}
                onChange={(e) =>
                  patch(row.id, { caption: e.target.value, error: undefined })
                }
              />
            )}
            {!busy && !row.scheduled && (
              <div style={grid}>
                {row.error && !row.uncertain && (
                  <Button
                    disabled={
                      (row.retryAction !== 'schedule' && !configured) ||
                      ((row.retryAction === 'schedule' ||
                        (auto && row.retryAction !== 'rewrite')) &&
                        !canPlan)
                    }
                    onClick={() => void run(row.retryAction ?? 'retry', [row])}
                  >
                    {row.retryAction === 'schedule'
                      ? 'Thử lên lịch lại'
                      : 'Thử lại'}
                  </Button>
                )}
                {row.caption && !row.uncertain && !row.error && (
                  <Button
                    disabled={!configured}
                    onClick={() => void run('rewrite', [row])}
                  >
                    Viết lại
                  </Button>
                )}
                {!scheduled && (
                  <Button
                    onClick={() =>
                      setRows((current) =>
                        current.filter((r) => r.id !== row.id),
                      )
                    }
                  >
                    Bỏ video
                  </Button>
                )}
              </div>
            )}
          </div>
        </article>
      ))}
    </section>
  )
}
