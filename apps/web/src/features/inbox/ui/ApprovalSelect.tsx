import type { VideoCard } from '@tap/shared'
import { Select } from 'antd'
import { usePalette } from '../../../shared/ui/atoms/design'
import { useInboxActions } from '../inbox.api'

/** Chỉ video có bài nháp hoặc đang chờ đăng và có caption mới duyệt được. */
export const canApprove = (v: VideoCard) =>
  Boolean(v.targetId && v.caption?.trim()) &&
  (v.status === 'draft' || v.status === 'queued')

/**
 * Duyệt caption ngay trên bảng: chỉ bài đã duyệt mới được xếp lịch tự đăng.
 * Bỏ duyệt đưa bài về nháp.
 */
export function ApprovalSelect({ video }: { video: VideoCard }) {
  const p = usePalette()
  const { approve, unapprove } = useInboxActions()
  const pending = approve.isPending || unapprove.isPending
  const error = approve.error ?? unapprove.error
  const approved = video.status === 'queued'
  return (
    // Chặn click lan lên hàng để chọn trạng thái không mở chi tiết video.
    // biome-ignore lint/a11y/noStaticElementInteractions: chỉ chặn sự kiện
    // biome-ignore lint/a11y/useKeyWithClickEvents: chỉ chặn sự kiện
    <div onClick={(e) => e.stopPropagation()}>
      <Select
        size="small"
        aria-label={`Trạng thái duyệt ${video.filename}`}
        value={approved ? 'queued' : 'draft'}
        loading={pending}
        disabled={pending}
        popupMatchSelectWidth={false}
        options={
          approved
            ? [
                { value: 'queued', label: 'Đã duyệt · chờ đăng' },
                { value: 'unapprove', label: 'Bỏ duyệt' },
              ]
            : [
                { value: 'draft', label: 'Chờ duyệt' },
                { value: 'approve', label: 'Duyệt' },
              ]
        }
        onChange={(v) => {
          approve.reset()
          unapprove.reset()
          if (v === 'approve') approve.mutate(video.id)
          if (v === 'unapprove') unapprove.mutate(video.id)
        }}
      />
      {error && (
        <small role="alert" style={{ display: 'block', color: p.rose }}>
          {error.message}
        </small>
      )}
    </div>
  )
}
