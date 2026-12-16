import { DeleteOutlined, PictureOutlined } from '@ant-design/icons'
import type { CommentDraftItem } from '@tap/shared'
import { Button, Input } from 'antd'
import { type ChangeEvent, useRef } from 'react'
import { env } from '../../config/env'
import { usePalette } from '../atoms/design'

export const MAX_COMMENT_TIERS = 20

export type CommentDraftRow = {
  uid: string
  text: string
  mediaId: string | null
  mediaUrl?: string | null
  uploading?: boolean
  uploadError?: string | null
}

let uidCounter = 0
function nextUid(): string {
  uidCounter += 1
  return `cmt-${Date.now()}-${uidCounter}`
}

export function createCommentRow(
  initial?: Partial<CommentDraftRow>,
): CommentDraftRow {
  return {
    uid: initial?.uid ?? nextUid(),
    text: initial?.text ?? '',
    mediaId: initial?.mediaId ?? null,
    mediaUrl: initial?.mediaUrl ?? null,
    uploading: initial?.uploading ?? false,
    uploadError: initial?.uploadError ?? null,
  }
}

export function toCommentDraftItems(
  rows: CommentDraftRow[],
): CommentDraftItem[] {
  return rows
    .filter((r) => r.text.trim() !== '' || Boolean(r.mediaId))
    .map((r) => ({
      text: r.text,
      mediaId: r.mediaId ?? null,
    }))
}

export function resolveCommentMediaUrl(
  mediaId: string | null | undefined,
  mediaUrl?: string | null,
): string {
  const raw = mediaUrl || (mediaId ? `/api/media/${mediaId}/file` : '')
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw) || !env.apiBase) return raw
  return `${env.apiBase}${raw}`
}

/** Danh sách các tầng bình luận thủ công (tối đa 20 tầng), mỗi tầng tùy chọn 1 ảnh đính kèm. */
export function CommentDraftList({
  items,
  onChange,
  onUpload,
  maxItems = MAX_COMMENT_TIERS,
  minItems = 0,
  firstInputId,
  placeholder = 'Nội dung bình luận (hỗ trợ spintax, {caption}, {link})',
  disabled = false,
}: {
  items: CommentDraftRow[]
  onChange: (updater: (prev: CommentDraftRow[]) => CommentDraftRow[]) => void
  onUpload: (file: File) => Promise<{ id: string }>
  maxItems?: number
  minItems?: number
  firstInputId?: string
  placeholder?: string
  disabled?: boolean
}) {
  const p = usePalette()
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  const patchRow = (uid: string, patch: Partial<CommentDraftRow>) =>
    onChange((cur) => cur.map((x) => (x.uid === uid ? { ...x, ...patch } : x)))

  const handleImagePick = async (
    uid: string,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return

    patchRow(uid, { uploading: true, uploadError: null })
    try {
      const uploaded = await onUpload(file)
      patchRow(uid, {
        mediaId: uploaded.id,
        mediaUrl: `/api/media/${uploaded.id}/file`,
        uploading: false,
        uploadError: null,
      })
    } catch (err) {
      patchRow(uid, {
        uploading: false,
        uploadError:
          err instanceof Error ? err.message : 'Tải ảnh bình luận thất bại',
      })
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.map((item, idx) => {
        const thumbUrl = item.mediaId
          ? resolveCommentMediaUrl(item.mediaId, item.mediaUrl)
          : ''
        return (
          <div
            key={item.uid}
            style={{
              padding: 12,
              borderRadius: 8,
              border: `1px solid ${p.rowLine}`,
              background: p.card2,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: p.muted,
                  textTransform: 'uppercase',
                  letterSpacing: '.06em',
                }}
              >
                Tầng {idx + 1}
              </span>
              {items.length > minItems && (
                <Button
                  type="text"
                  size="small"
                  danger
                  disabled={disabled}
                  aria-label={`Xóa tầng ${idx + 1}`}
                  icon={<DeleteOutlined />}
                  onClick={() =>
                    onChange((cur) => cur.filter((x) => x.uid !== item.uid))
                  }
                >
                  Xóa
                </Button>
              )}
            </div>

            <Input.TextArea
              id={idx === 0 ? firstInputId : undefined}
              aria-label={`Nội dung comment tầng ${idx + 1}`}
              autoSize={{ minRows: 2, maxRows: 6 }}
              disabled={disabled}
              value={item.text}
              placeholder={placeholder}
              onChange={(e) => patchRow(item.uid, { text: e.target.value })}
            />

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <input
                ref={(el) => {
                  inputRefs.current[item.uid] = el
                }}
                type="file"
                hidden
                accept="image/*"
                data-testid={`comment-image-input-${idx}`}
                onChange={(e) => void handleImagePick(item.uid, e)}
              />

              {item.mediaId ? (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <img
                    src={thumbUrl}
                    alt={`Ảnh comment tầng ${idx + 1}`}
                    style={{
                      width: 48,
                      height: 48,
                      objectFit: 'cover',
                      borderRadius: 6,
                      border: `1px solid ${p.rowLine}`,
                      display: 'block',
                    }}
                  />
                  <Button
                    size="small"
                    shape="round"
                    disabled={disabled || item.uploading}
                    aria-label={`Gỡ ảnh tầng ${idx + 1}`}
                    onClick={() =>
                      patchRow(item.uid, {
                        mediaId: null,
                        mediaUrl: null,
                        uploadError: null,
                      })
                    }
                  >
                    Gỡ ảnh
                  </Button>
                </div>
              ) : (
                <Button
                  size="small"
                  shape="round"
                  disabled={disabled || item.uploading}
                  loading={item.uploading}
                  icon={<PictureOutlined />}
                  onClick={() => inputRefs.current[item.uid]?.click()}
                >
                  {item.uploading ? 'Đang tải ảnh...' : 'Đính kèm ảnh'}
                </Button>
              )}

              {item.uploadError && (
                <span style={{ fontSize: 12, color: p.rose }}>
                  {item.uploadError}
                </span>
              )}
            </div>
          </div>
        )
      })}

      {items.length < maxItems && (
        <div>
          <Button
            type="dashed"
            shape="round"
            disabled={disabled}
            onClick={() => onChange((cur) => [...cur, createCommentRow()])}
          >
            + Thêm tầng comment ({items.length}/{maxItems})
          </Button>
        </div>
      )}
    </div>
  )
}
