import { DeleteOutlined, ReloadOutlined } from '@ant-design/icons'
import type { VideoCaptionResult, VideoCard } from '@tap/shared'
import { Alert, Button, Drawer, Input } from 'antd'
import { useEffect, useState } from 'react'
import { alpha, STATUS_COLOR } from '../../../app/theme'
import { env } from '../../../shared/config/env'
import { formatVn } from '../../../shared/lib/time'
import { usePalette } from '../../../shared/ui/atoms/design'
import { RecipientPage } from '../../../shared/ui/atoms/RecipientPage'
import { STATUS_LABEL } from '../../queue/target-actions'
import { useInboxActions } from '../inbox.api'

export const videoStatus = {
  ...STATUS_LABEL,
  moving: 'Đang nhập',
  analyzing: 'Đang phân tích',
  ready: 'Đang tạo bài',
  stored: 'Chỉ lưu kho',
  import_failed: 'Cần kiểm tra',
}
const videoColors = {
  ...STATUS_COLOR,
  moving: 'sky',
  analyzing: 'sky',
  ready: 'sky',
  stored: 'muted',
  import_failed: 'rose',
} as const
export const captionSources = {
  gemini: 'Gemini',
  filename: 'Tạm từ tên file',
  manual: 'Sửa tay',
  legacy: 'Đã nhập trước đây',
}

export function VideoStatus({ status }: { status: VideoCard['status'] }) {
  const color = usePalette()[videoColors[status]]
  return (
    <span className="video-status" style={{ color, background: alpha(color) }}>
      {videoStatus[status]}
    </span>
  )
}

export function videoCaption(video: VideoCard) {
  if (video.caption) return video.caption
  if (video.status === 'analyzing') return 'Gemini đang đọc video…'
  if (video.status === 'moving') return 'Đang nhập video…'
  return 'Chưa có caption'
}

export function duration(seconds: number | null) {
  if (seconds === null) return null
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export function mediaNotice(video: VideoCard) {
  if (video.available && video.mediaId) return null
  if (video.status === 'moving') return 'Đang chuyển video…'
  if (video.status === 'import_failed') return 'Không có video để phát'
  return 'Đã dọn video'
}

/** Sửa được caption khi video đã nhập xong và bài chưa đăng. */
export function canEditCaption(video: VideoCard) {
  return (
    video.captionSource !== 'legacy' &&
    ![
      'moving',
      'analyzing',
      'ready',
      'import_failed',
      'publishing',
      'published',
    ].includes(video.status)
  )
}
export const canRegenerate = (video: VideoCard) =>
  canEditCaption(video) && video.available && Boolean(video.mediaId)

function resultMessage(result: VideoCaptionResult) {
  if (result.scheduledAt)
    return {
      type: 'success' as const,
      text: `Đã lưu caption và hẹn đăng lúc ${formatVn(result.scheduledAt)}.`,
    }
  if (result.note)
    return {
      type: 'warning' as const,
      text: `Đã lưu caption, bài vẫn là nháp: ${result.note}`,
    }
  return { type: 'success' as const, text: 'Đã lưu caption.' }
}

export function VideoDetail({
  video,
  onClose,
  onRemove,
}: {
  video: VideoCard
  onClose: () => void
  onRemove?: () => void
}) {
  const p = usePalette()
  const { updateCaption, regenerateCaption } = useInboxActions()
  const [failed, setFailed] = useState(false)
  const [text, setText] = useState(video.caption ?? '')
  const [done, setDone] = useState<VideoCaptionResult | null>(null)
  // Caption đổi từ máy chủ (tạo lại, nhập xong) thì nạp lại ô sửa.
  useEffect(() => setText(video.caption ?? ''), [video.caption])
  const notice =
    mediaNotice(video) ??
    (failed ? 'Không phát được video trong trình duyệt.' : null)
  const busy = updateCaption.isPending || regenerateCaption.isPending
  const error = updateCaption.error ?? regenerateCaption.error
  const editable = canEditCaption(video)
  const reason =
    video.reason === 'destination_changed'
      ? 'Trang nhận đã thay đổi. Hãy kiểm tra lại trang hoặc nhóm.'
      : (video.reason ??
        (video.status === 'import_failed'
          ? 'Xem nhật ký nhập trong Thiết lập kho.'
          : video.status === 'failed'
            ? 'Đăng bài thất bại.'
            : null))
  const captionDraft =
    video.status === 'draft' && video.captionSource === 'filename'
  const run = (action: () => Promise<VideoCaptionResult>) => {
    setDone(null)
    updateCaption.reset()
    regenerateCaption.reset()
    action().then(setDone, () => {})
  }
  const message = done ? resultMessage(done) : null
  const fields = [
    [
      'Lịch đăng',
      video.scheduledAt ? formatVn(video.scheduledAt) : 'Chưa có lịch',
    ],
    ['Nhập lúc', formatVn(video.createdAt)],
  ] as const

  return (
    <Drawer
      open
      size={520}
      onClose={onClose}
      closable={{ 'aria-label': 'Đóng chi tiết video' }}
      title={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ wordBreak: 'break-all' }}>{video.filename}</span>
          <span
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
              fontSize: 13,
              fontWeight: 400,
              color: p.muted,
            }}
          >
            <VideoStatus status={video.status} />
            <RecipientPage name={video.pageName} />
            {duration(video.durationSec)}
          </span>
        </div>
      }
      footer={
        onRemove ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Button danger icon={<DeleteOutlined />} onClick={onRemove}>
              Xóa khỏi kho
            </Button>
            <small style={{ color: p.muted }}>
              File trên ổ đĩa vẫn được giữ
            </small>
          </div>
        ) : null
      }
    >
      <div className="video-detail">
        {notice ? (
          <div
            style={{
              background: p.chip,
              color: p.muted,
              padding: 20,
              textAlign: 'center',
              borderRadius: 10,
            }}
          >
            {notice}
          </div>
        ) : (
          // biome-ignore lint/a11y/useMediaCaption: Source uploads have no subtitle tracks.
          <video
            key={video.mediaId}
            aria-label={video.filename}
            controls
            playsInline
            preload="metadata"
            onError={() => setFailed(true)}
            src={
              env.apiBase +
              '/api/media/' +
              encodeURIComponent(video.mediaId ?? '') +
              '/file'
            }
          />
        )}
        {(reason || captionDraft) && (
          <div
            style={{
              background: p.warnBg,
              color: p.warnText,
              padding: 12,
              borderRadius: 8,
              lineHeight: 1.5,
            }}
          >
            {reason}
            {captionDraft && (
              <strong style={{ display: 'block' }}>
                Chưa có caption AI nên bài chỉ là nháp. Tạo lại hoặc sửa caption
                để tự hẹn lịch.
              </strong>
            )}
          </div>
        )}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <strong>Caption</strong>
            {video.captionSource && (
              <small
                style={{
                  fontWeight: 700,
                  color: video.captionSource === 'filename' ? p.amber : p.muted,
                }}
              >
                {captionSources[video.captionSource]}
              </small>
            )}
          </div>
          {editable ? (
            <>
              <Input.TextArea
                aria-label="Nội dung caption"
                autoSize={{ minRows: 3, maxRows: 12 }}
                maxLength={2200}
                value={text}
                disabled={busy}
                onChange={(e) => setText(e.target.value)}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {canRegenerate(video) && (
                  <Button
                    icon={<ReloadOutlined />}
                    loading={regenerateCaption.isPending}
                    disabled={busy}
                    onClick={() =>
                      run(() => regenerateCaption.mutateAsync(video.id))
                    }
                  >
                    {regenerateCaption.isPending
                      ? 'Gemini đang xem video…'
                      : 'Tạo lại caption AI'}
                  </Button>
                )}
                <Button
                  type="primary"
                  loading={updateCaption.isPending}
                  disabled={
                    busy || !text.trim() || text.trim() === video.caption
                  }
                  onClick={() =>
                    run(() =>
                      updateCaption.mutateAsync({
                        id: video.id,
                        text: text.trim(),
                      }),
                    )
                  }
                >
                  Lưu caption
                </Button>
              </div>
            </>
          ) : (
            <p
              style={{
                margin: 0,
                color: video.caption ? p.text : p.muted,
                whiteSpace: 'pre-wrap',
              }}
            >
              {videoCaption(video)}
            </p>
          )}
          {error && <Alert type="error" showIcon title={error.message} />}
          {message && (
            <Alert type={message.type} showIcon title={message.text} />
          )}
        </section>
        {video.renderedContent && video.renderedContent !== video.caption && (
          <section>
            <strong>Nội dung bài đăng</strong>
            <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>
              {video.renderedContent}
            </p>
          </section>
        )}
        <dl>
          {fields.map(([label, value]) => (
            <div key={label} style={{ borderTop: `1px solid ${p.rowLine}` }}>
              <dt style={{ color: p.muted }}>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          {video.targetId && (
            <div style={{ borderTop: `1px solid ${p.rowLine}` }}>
              <dt style={{ color: p.muted }}>Bài đăng</dt>
              <dd>
                <a
                  href={`/hang-doi?targetId=${encodeURIComponent(video.targetId)}`}
                  style={{ fontWeight: 700 }}
                >
                  Mở trong Hàng đợi →
                </a>
              </dd>
            </div>
          )}
        </dl>
      </div>
    </Drawer>
  )
}
