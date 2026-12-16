import {
  type AddImagePoolItemsBody,
  extractSeqFromFilename,
  type PoolItemDto,
  type PoolStrategy,
} from '@tap/shared'
import { Alert, Popconfirm, Progress } from 'antd'
import { type ChangeEvent, useMemo, useState } from 'react'
import { pillStyle, Tag, usePalette } from '../../../shared/ui/atoms/design'
import { uploadCommentImage } from '../pools.api'

function resolveMediaUrl(item: PoolItemDto): string {
  if (item.mediaUrl) return item.mediaUrl
  if (item.mediaId) return `/api/media/${item.mediaId}/file`
  return ''
}

function validateSequentialFiles(
  files: File[],
  existingItems: PoolItemDto[],
): { ok: true; seqs: number[] } | { ok: false; message: string } {
  const existingSeqs = new Set(
    existingItems
      .map((it) => it.seq)
      .filter((seq): seq is number => seq !== null && seq !== undefined),
  )
  const batchSeqs = new Set<number>()
  const missing: string[] = []
  const duplicated: number[] = []
  const seqs: number[] = []

  for (const file of files) {
    const seq = extractSeqFromFilename(file.name)
    if (seq === null) {
      missing.push(file.name)
      continue
    }
    if (batchSeqs.has(seq) || existingSeqs.has(seq)) {
      duplicated.push(seq)
      continue
    }
    batchSeqs.add(seq)
    seqs.push(seq)
  }

  if (missing.length > 0) {
    return {
      ok: false,
      message: `Kho Khớp STT yêu cầu số thứ tự ở đầu tên tệp (ví dụ: 1_anh.jpg). Tệp thiếu STT: ${missing.join(', ')}`,
    }
  }
  if (duplicated.length > 0) {
    return {
      ok: false,
      message: `Trùng STT trong danh sách hoặc với ảnh đã có trong kho: ${[...new Set(duplicated)].join(', ')}`,
    }
  }
  return { ok: true, seqs }
}

/** Trình quản lý ảnh cho kho `comment_image`: upload nhiều ảnh, kiểm tra STT, xem lưới thumbnail, xoá. */
export function CommentImageItemsEditor({
  items,
  strategy = 'random',
  uploadImage = uploadCommentImage,
  onAddImageItems,
  onClear,
  onRemove,
  addingImages = false,
  clearing = false,
  removingId = null,
}: {
  items: PoolItemDto[]
  strategy?: PoolStrategy
  uploadImage?: (file: File) => Promise<{ id: string }>
  onAddImageItems?: (items: AddImagePoolItemsBody['items']) => Promise<unknown>
  onClear?: () => unknown
  onRemove: (itemId: string) => unknown
  addingImages?: boolean
  clearing?: boolean
  removingId?: string | null
}) {
  const p = usePalette()
  const [uploadState, setUploadState] = useState<{
    done: number
    total: number
  } | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const missingSeqCount = useMemo(
    () =>
      strategy === 'sequential'
        ? items.filter((it) => it.seq === null || it.seq === undefined).length
        : 0,
    [items, strategy],
  )

  const busy = uploadState !== null || addingImages || clearing

  const handleFilesChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const files = Array.from(input.files ?? [])
    try {
      if (files.length === 0 || !onAddImageItems) return
      setUploadError(null)

      let seqs: Array<number | null> = files.map(() => null)
      if (strategy === 'sequential') {
        const checked = validateSequentialFiles(files, items)
        if (!checked.ok) {
          setUploadError(checked.message)
          return
        }
        seqs = checked.seqs
      }

      setUploadState({ done: 0, total: files.length })
      const prepared: AddImagePoolItemsBody['items'] = []
      const failed: Array<{ filename: string; message: string }> = []
      for (const [index, file] of files.entries()) {
        try {
          const media = await uploadImage(file)
          const seq = seqs[index] ?? null
          prepared.push({
            mediaId: media.id,
            filename: file.name,
            ...(seq !== null ? { seq } : {}),
          })
        } catch (err) {
          failed.push({
            filename: file.name,
            message:
              err instanceof Error && err.message
                ? err.message
                : 'Không tải được ảnh lên kho.',
          })
        }
        setUploadState({ done: index + 1, total: files.length })
      }

      if (prepared.length > 0) {
        try {
          await onAddImageItems(prepared)
        } catch {
          // Lỗi API lưu mục do trang cha (actionError) hiển thị để tránh trùng Alert.
        }
      }

      if (failed.length > 0) {
        setUploadError(
          `Đã tải ${prepared.length}/${files.length} ảnh; lỗi ${failed.length} tệp: ${failed.map((f) => `${f.filename} (${f.message})`).join(', ')}`,
        )
      }
    } finally {
      setUploadState(null)
      input.value = ''
    }
  }

  const removeOne = async (itemId: string) => {
    try {
      await onRemove(itemId)
    } catch {
      // Lỗi do nơi gọi hiển thị.
    }
  }

  const smallBtn = {
    ...pillStyle(p, 'outline', 32),
    padding: '0 12px',
    fontSize: 12,
    fontFamily: 'inherit',
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          padding: 16,
          borderRadius: 8,
          background: p.card2,
          border: `1px solid ${p.rowLine}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: p.text }}>
              Tải ảnh vào kho comment
            </span>
            <span style={{ fontSize: 12, color: p.muted }}>
              {strategy === 'sequential'
                ? 'Chế độ Khớp STT: tên tệp ảnh phải bắt đầu bằng số thứ tự (ví dụ: 01_san-pham.jpg).'
                : 'Chọn một hoặc nhiều ảnh (JPG, PNG, WEBP) để xoay vòng khi bình luận.'}
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <label
              style={{
                ...pillStyle(p, 'primary', 38),
                fontSize: 13,
                padding: '0 16px',
                opacity: busy ? 0.5 : 1,
                cursor: busy ? 'not-allowed' : 'pointer',
              }}
            >
              <span>{busy ? 'Đang tải ảnh...' : 'Chọn ảnh tải lên'}</span>
              <input
                type="file"
                multiple
                disabled={busy}
                aria-label="Chọn ảnh tải lên"
                accept="image/jpeg,image/png,image/webp,image/*"
                onChange={handleFilesChange}
                className="sr-only"
              />
            </label>

            {onClear && (
              <Popconfirm
                title="Xoá sạch toàn bộ ảnh trong kho?"
                description="Thao tác này sẽ xoá hết các ảnh hiện tại."
                okText="Xoá sạch"
                cancelText="Huỷ"
                okButtonProps={{ danger: true }}
                onConfirm={async () => {
                  try {
                    await onClear()
                  } catch {
                    // React Query mutation error state already handled by page Alert.
                  }
                }}
              >
                <button
                  type="button"
                  disabled={items.length === 0 || busy}
                  style={{
                    ...pillStyle(p, 'outline', 38),
                    fontFamily: 'inherit',
                    color: p.rose,
                    opacity: items.length === 0 || busy ? 0.5 : 1,
                    cursor:
                      items.length === 0 || busy ? 'not-allowed' : 'pointer',
                  }}
                >
                  {clearing ? 'Đang xoá...' : 'Xoá sạch'}
                </button>
              </Popconfirm>
            )}
          </div>
        </div>

        {uploadState && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 12, color: p.muted }}>
              Đang tải {uploadState.done}/{uploadState.total} ảnh...
            </span>
            <Progress
              percent={Math.round(
                (uploadState.done / Math.max(uploadState.total, 1)) * 100,
              )}
              size="small"
            />
          </div>
        )}

        {uploadError && <Alert type="error" showIcon title={uploadError} />}
      </div>

      {missingSeqCount > 0 && (
        <Alert
          type="warning"
          showIcon
          title={`Có ${missingSeqCount} ảnh chưa có STT. Hãy xoá và tải lại tệp có STT ở đầu tên (ví dụ: 1_anh.jpg) để dùng chế độ Khớp STT.`}
        />
      )}

      {items.length === 0 ? (
        <div style={{ color: p.muted, fontSize: 14 }}>
          Kho ảnh chưa có ảnh nào. Hãy chọn nhiều ảnh để tải lên.
        </div>
      ) : (
        <ul
          aria-label="Danh sách ảnh trong kho"
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
            gap: 12,
          }}
        >
          {items.map((it) => {
            const src = resolveMediaUrl(it)
            return (
              <li
                key={it.id}
                style={{
                  borderRadius: 8,
                  border: `1px solid ${p.rowLine}`,
                  background: p.card2,
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    width: '100%',
                    aspectRatio: '1 / 1',
                    borderRadius: 6,
                    overflow: 'hidden',
                    background: p.inputBg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {src ? (
                    <img
                      src={src}
                      alt={it.text}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: 12, color: p.muted }}>
                      Thiếu ảnh
                    </span>
                  )}
                </div>

                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: p.text,
                    wordBreak: 'break-word',
                    lineHeight: 1.35,
                  }}
                >
                  {it.text}
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    marginTop: 'auto',
                  }}
                >
                  {it.seq !== null && it.seq !== undefined ? (
                    <Tag color={p.lilac} bg="rgba(180,163,242,.16)">
                      STT {it.seq}
                    </Tag>
                  ) : strategy === 'sequential' ? (
                    <Tag color={p.amber} bg={p.badgeBg}>
                      Chưa có STT
                    </Tag>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    disabled={removingId === it.id}
                    onClick={() => void removeOne(it.id)}
                    style={{ ...smallBtn, color: p.rose }}
                  >
                    {removingId === it.id ? 'Đang xoá...' : 'Xoá'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
