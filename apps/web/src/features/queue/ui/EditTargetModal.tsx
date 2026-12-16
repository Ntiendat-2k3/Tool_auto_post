import type {
  CommentDraftItem,
  CommentStatus,
  TargetCommentDto,
  TargetDto,
  UpdateTarget,
} from '@tap/shared'
import { Alert, Button, Input, Modal } from 'antd'
import { useState } from 'react'
import { Tag, usePalette } from '../../../shared/ui/atoms/design'
import {
  CommentDraftList,
  type CommentDraftRow,
  createCommentRow,
  resolveCommentMediaUrl,
  toCommentDraftItems,
} from '../../../shared/ui/molecules/CommentDraftList'
import { uploadCommentImage } from '../../composer/composer.api'
import { fetchVariant } from '../queue.api'

const COMMENT_STATUS_LABEL: Record<CommentStatus, string> = {
  pending: 'Chờ đăng',
  posted: 'Đã đăng',
  failed: 'Lỗi',
  cancelled: 'Đã hủy',
}

function sortedComments(list: TargetCommentDto[]): TargetCommentDto[] {
  return [...list].sort((a, b) => a.orderIndex - b.orderIndex)
}

function initialDraftComments(target: TargetDto): CommentDraftRow[] {
  const existing = sortedComments(target.comments ?? [])
  if (existing.length > 0) {
    return existing
      .filter((c) => c.status === 'pending' || c.status === 'failed')
      .map((c) =>
        createCommentRow({
          text: c.text,
          mediaId: c.mediaId ?? null,
          mediaUrl: c.mediaUrl ?? null,
        }),
      )
  }
  if (target.renderedComment && target.renderedComment.trim() !== '') {
    return [createCommentRow({ text: target.renderedComment })]
  }
  return []
}

export function EditTargetModal({
  target,
  busy,
  onClose,
  onSave,
  onUpload = uploadCommentImage,
}: {
  target: TargetDto
  busy?: boolean
  onClose: () => void
  onSave: (v: UpdateTarget & { comments: CommentDraftItem[] }) => void
  onUpload?: (file: File) => Promise<{ id: string }>
}) {
  const p = usePalette()
  const [content, setContent] = useState(target.renderedContent)
  const [draftComments, setDraftComments] = useState<CommentDraftRow[]>(() =>
    initialDraftComments(target),
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const existingComments = sortedComments(target.comments ?? [])
  const uploadingComments = draftComments.some((c) => Boolean(c.uploading))

  function statusTagColors(status: CommentStatus) {
    if (status === 'posted') return { color: p.mint, bg: p.badgeBg }
    if (status === 'failed') return { color: p.rose, bg: p.badgeBg }
    if (status === 'cancelled') return { color: p.dim, bg: p.card2 }
    return { color: p.sky, bg: p.badgeBg }
  }

  async function reroll() {
    setLoading(true)
    setError(null)
    try {
      const v = await fetchVariant(target.id)
      setContent(v.renderedContent)
      if (v.renderedComments && v.renderedComments.length > 0) {
        setDraftComments(
          v.renderedComments.map((c) =>
            createCommentRow({
              text: c.text,
              mediaId: c.mediaId ?? null,
              mediaUrl: c.mediaUrl ?? null,
            }),
          ),
        )
      } else if (v.renderedComment && v.renderedComment.trim() !== '') {
        setDraftComments([createCommentRow({ text: v.renderedComment })])
      } else {
        setDraftComments([])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lấy được biến thể')
    } finally {
      setLoading(false)
    }
  }

  function handleSave() {
    if (uploadingComments) {
      setError('Đang tải ảnh bình luận, vui lòng chờ.')
      return
    }
    if (draftComments.some((c) => Boolean(c.uploadError))) {
      setError('Có ảnh bình luận tải lên lỗi, hãy thử lại hoặc gỡ ảnh.')
      return
    }
    const nextComments = toCommentDraftItems(draftComments)
    onSave({
      renderedContent: content,
      renderedComment: nextComments[0]?.text ?? null,
      comments: nextComments,
    })
  }

  return (
    <Modal
      open
      width={640}
      title={`Sửa bài - ${target.pageName}`}
      okText="Lưu"
      cancelText="Đóng"
      okButtonProps={{
        shape: 'round',
        loading: busy,
        disabled: uploadingComments,
      }}
      cancelButtonProps={{ shape: 'round' }}
      onCancel={onClose}
      onOk={handleSave}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {error && <Alert type="error" showIcon title={error} />}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Nội dung</span>
          <Input.TextArea
            aria-label="Nội dung"
            rows={5}
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </div>

        {existingComments.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              Danh sách bình luận hiện có ({existingComments.length})
            </span>
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {existingComments.map((c, idx) => {
                const tc = statusTagColors(c.status)
                const thumb =
                  c.mediaId || c.mediaUrl
                    ? resolveCommentMediaUrl(c.mediaId, c.mediaUrl)
                    : ''
                return (
                  <li
                    key={c.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 6,
                      border: `1px solid ${p.rowLine}`,
                      background: p.card2,
                    }}
                  >
                    {thumb && (
                      <img
                        src={thumb}
                        alt={`Ảnh comment #${idx + 1}`}
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 4,
                          objectFit: 'cover',
                          flex: 'none',
                        }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 6,
                          alignItems: 'center',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: p.dim,
                          }}
                        >
                          #{idx + 1}
                        </span>
                        <Tag color={tc.color} bg={tc.bg}>
                          {COMMENT_STATUS_LABEL[c.status]}
                        </Tag>
                        {c.fbCommentId && (
                          <span style={{ fontSize: 11, color: p.muted }}>
                            ID: {c.fbCommentId}
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          marginTop: 4,
                          fontSize: 13,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {c.text.trim() !== ''
                          ? c.text
                          : thumb
                            ? '(chỉ ảnh)'
                            : ''}
                      </div>
                      {c.errorMessage && (
                        <div
                          style={{
                            marginTop: 4,
                            fontSize: 12,
                            color: p.rose,
                          }}
                        >
                          {c.errorMessage}
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            Bình luận chờ đăng (thêm / sửa / xóa)
          </span>
          <CommentDraftList
            items={draftComments}
            onChange={(updater) => {
              setDraftComments(updater)
              setError(null)
            }}
            onUpload={onUpload}
          />
        </div>

        <div>
          <Button shape="round" loading={loading} onClick={() => void reroll()}>
            Chọn lại biến thể
          </Button>
        </div>
      </div>
    </Modal>
  )
}
