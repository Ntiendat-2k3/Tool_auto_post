import type { VideoCard } from '@tap/shared'
import { Modal } from 'antd'
import { useState } from 'react'
import { alpha, STATUS_COLOR } from '../../../app/theme'
import { env } from '../../../shared/config/env'
import { formatVn } from '../../../shared/lib/time'
import { usePalette } from '../../../shared/ui/atoms/design'
import { STATUS_LABEL } from '../../queue/target-actions'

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
  filename: 'Tên file',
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

export function VideoDetail({
  video,
  onClose,
}: {
  video: VideoCard
  onClose: () => void
}) {
  const p = usePalette()
  const [failed, setFailed] = useState(false)
  const notice =
    mediaNotice(video) ??
    (failed ? 'Không phát được video trong trình duyệt.' : null)
  const reason =
    video.reason === 'destination_changed'
      ? 'Trang nhận đã thay đổi. Hãy kiểm tra lại trang hoặc nhóm.'
      : video.reason
  const fields = [
    ['Tên gốc', video.filename],
    ['Thời lượng', duration(video.durationSec) ?? 'Chưa rõ'],
    ['Thư mục nguồn', video.folder],
    ['Trang nhận', video.pageName ?? 'Chưa chọn'],
    ['Trạng thái', <VideoStatus key="status" status={video.status} />],
    ['Nhập lúc', formatVn(video.createdAt)],
    [
      'Lịch đăng',
      video.scheduledAt ? formatVn(video.scheduledAt) : 'Chưa có lịch',
    ],
  ] as const
  return (
    <Modal
      open
      centered
      title="Chi tiết video"
      width={560}
      footer={null}
      onCancel={onClose}
      styles={{ body: { maxHeight: '76dvh', overflowY: 'auto' } }}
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
        <p style={{ color: video.caption ? p.text : p.muted, fontSize: 16 }}>
          {videoCaption(video)}
        </p>
        {video.captionSource && (
          <strong
            style={{
              color: video.captionSource === 'filename' ? p.amber : p.muted,
            }}
          >
            Nguồn caption · {captionSources[video.captionSource]}
          </strong>
        )}
        {(reason ||
          video.status === 'import_failed' ||
          video.status === 'failed') && (
          <p
            style={{
              background: p.warnBg,
              color: p.warnText,
              padding: 12,
              borderRadius: 8,
            }}
          >
            {reason ||
              (video.status === 'failed'
                ? 'Xem lỗi đăng bài trong Hàng đợi.'
                : 'Xem nhật ký nhập trong Thiết lập kho.')}
          </p>
        )}
        {video.renderedContent && video.renderedContent !== video.caption && (
          <>
            <h3>Nội dung bài đăng</h3>
            <p>{video.renderedContent}</p>
          </>
        )}
        <dl>
          {fields.map(([label, value]) => (
            <div key={label} style={{ borderTop: `1px solid ${p.rowLine}` }}>
              <dt style={{ color: p.muted }}>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <small style={{ color: p.muted }}>
          Thời gian hiển thị theo giờ Việt Nam.
        </small>
      </div>
    </Modal>
  )
}
