import type { BackfillCommentsBody, TargetDto } from '@tap/shared'
import { Alert, Button, Checkbox, Modal, Radio } from 'antd'
import { useState } from 'react'
import { usePalette } from '../../../shared/ui/atoms/design'
import {
  CommentDraftList,
  type CommentDraftRow,
  createCommentRow,
  toCommentDraftItems,
} from '../../../shared/ui/molecules/CommentDraftList'
import { uploadCommentImage } from '../../composer/composer.api'
import type { BackfillCommentsResult } from '../queue.api'

type BackfillMode = 'use_page_config' | 'manual'

const SKIP_REASON_LABEL: Record<string, string> = {
  already_has_comments: 'Đã có comment',
  missing_source_filename: 'Thiếu tên tệp nguồn để khớp STT / tên tệp',
  missing_seq: 'Tên tệp nguồn không có STT',
  missing_comment_seq: 'Không tìm thấy câu comment khớp STT',
  no_comments: 'Trang chưa cấu hình comment hoặc kho trống',
  not_published: 'Bài chưa ở trạng thái đã đăng',
  missing_fb_post_id: 'Thiếu ID bài viết trên Facebook',
  not_found: 'Không tìm thấy bài đăng',
}

export function isEligibleForBackfill(t: TargetDto): boolean {
  return t.status === 'published' && Boolean(t.fbPostId)
}

export function BackfillCommentModal({
  open,
  targets,
  busy = false,
  onClose,
  onSubmit,
  onUpload = uploadCommentImage,
}: {
  open: boolean
  targets: TargetDto[]
  busy?: boolean
  onClose: () => void
  onSubmit: (body: BackfillCommentsBody) => Promise<BackfillCommentsResult>
  onUpload?: (file: File) => Promise<{ id: string }>
}) {
  const p = usePalette()
  const [mode, setMode] = useState<BackfillMode>('use_page_config')
  const [onlyIfEmpty, setOnlyIfEmpty] = useState(true)
  const [comments, setComments] = useState<CommentDraftRow[]>(() => [
    createCommentRow(),
  ])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BackfillCommentsResult | null>(null)

  const eligible = targets.filter(isEligibleForBackfill)
  const ineligibleCount = targets.length - eligible.length
  const uploading =
    mode === 'manual' && comments.some((c) => Boolean(c.uploading))
  const isBusy = busy || submitting

  const targetById = new Map(targets.map((t) => [t.id, t]))

  async function handleSubmit() {
    setError(null)
    if (eligible.length === 0) {
      setError('Không có bài nào đủ điều kiện để rải bù comment.')
      return
    }
    if (mode === 'manual') {
      if (uploading) {
        setError('Đang tải ảnh bình luận, vui lòng chờ.')
        return
      }
      if (comments.some((c) => Boolean(c.uploadError))) {
        setError('Có ảnh bình luận tải lên lỗi, hãy thử lại hoặc gỡ ảnh.')
        return
      }
      const normalized = toCommentDraftItems(comments)
      if (normalized.length === 0) {
        setError('Cần ít nhất 1 comment có chữ hoặc ảnh đính kèm.')
        return
      }
      setSubmitting(true)
      try {
        const res = await onSubmit({
          targetIds: eligible.map((t) => t.id),
          mode: 'manual',
          onlyIfEmpty,
          comments: normalized,
        })
        setResult(res)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không rải bù được comment')
      } finally {
        setSubmitting(false)
      }
      return
    }

    setSubmitting(true)
    try {
      const res = await onSubmit({
        targetIds: eligible.map((t) => t.id),
        mode: 'use_page_config',
        onlyIfEmpty,
      })
      setResult(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không rải bù được comment')
    } finally {
      setSubmitting(false)
    }
  }

  const skippedEntries = result ? Object.entries(result.skippedReasons) : []

  return (
    <Modal
      open={open}
      width={620}
      title="Rải bù comment cho bài đã đăng"
      onCancel={onClose}
      footer={
        result ? (
          <Button type="primary" shape="round" onClick={onClose}>
            Đóng
          </Button>
        ) : (
          <>
            <Button shape="round" onClick={onClose} disabled={isBusy}>
              Đóng
            </Button>
            <Button
              type="primary"
              shape="round"
              loading={isBusy}
              disabled={eligible.length === 0 || uploading}
              onClick={() => void handleSubmit()}
            >
              Rải bù comment ({eligible.length})
            </Button>
          </>
        )
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: p.card2,
            border: `1px solid ${p.rowLine}`,
            fontSize: 13,
            color: p.text2,
          }}
        >
          {`Đã chọn ${targets.length} bài · ${eligible.length} bài đủ điều kiện (đã đăng và có ID bài viết)`}
          {ineligibleCount > 0 && (
            <span style={{ color: p.amber }}>
              {` · ${ineligibleCount} bài chưa đủ điều kiện sẽ không được gửi`}
            </span>
          )}
        </div>

        {eligible.length === 0 && !result && (
          <Alert
            type="warning"
            showIcon
            title="Cần chọn ít nhất 1 bài đã đăng (published) và có fbPostId để rải bù comment."
          />
        )}

        {error && <Alert type="error" showIcon title={error} />}

        {result ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Alert
              type={result.queued > 0 ? 'success' : 'info'}
              showIcon
              title={`Đã xếp hàng ${result.queued} bài${result.skipped > 0 ? ` · Bỏ qua ${result.skipped} bài` : ''}`}
            />
            {skippedEntries.length > 0 && (
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  fontSize: 13,
                  color: p.muted,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                {skippedEntries.map(([targetId, code]) => {
                  const target = targetById.get(targetId)
                  const label = target
                    ? `${target.pageName} (${targetId})`
                    : targetId
                  return (
                    <li key={targetId}>
                      <strong>{label}:</strong>{' '}
                      {SKIP_REASON_LABEL[code] ?? code}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                Nguồn nội dung comment
              </span>
              <Radio.Group
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value as BackfillMode)
                  setError(null)
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <Radio value="use_page_config">
                  Dùng cấu hình Comment của trang
                </Radio>
                <Radio value="manual">Nhập thủ công nhiều tầng</Radio>
              </Radio.Group>
            </div>

            <Checkbox
              checked={onlyIfEmpty}
              onChange={(e) => setOnlyIfEmpty(e.target.checked)}
            >
              Chỉ rải cho bài chưa có comment
            </Checkbox>

            {mode === 'manual' && (
              <CommentDraftList
                items={comments}
                onChange={(updater) => {
                  setComments(updater)
                  setError(null)
                }}
                onUpload={onUpload}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
