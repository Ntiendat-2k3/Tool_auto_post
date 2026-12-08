import {
  type CreatePost,
  type PageDto,
  type PlannedTarget,
  type PostDraft,
  type PostKind,
  postDraftSchema,
} from '@tap/shared'
import { Alert, Button, Checkbox, DatePicker, Input, Radio } from 'antd'
import { type ReactNode, useRef, useState } from 'react'
import { PALETTE } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'
import { isoToPicker, pickerToIso } from '../../../shared/lib/time'
import type { MediaPurpose, MediaUpload } from '../composer.api'
import { type MediaItem, MediaPicker } from './MediaPicker'
import { SchedulePreviewTable } from './SchedulePreviewTable'
import { SpintaxPreview } from './SpintaxPreview'

const KIND_LABEL: Record<PostKind, string> = {
  text: 'Văn bản',
  link: 'Link',
  photos: 'Ảnh',
  video: 'Video',
  reel: 'Reel',
}
const KIND_PURPOSE: Partial<Record<PostKind, MediaPurpose>> = {
  photos: 'image',
  video: 'video',
  reel: 'reel',
}
const MAX_PHOTOS = 10

type ScheduleMode = 'now' | 'at' | 'slots'

function Label({ children }: { children: ReactNode }) {
  const { mode } = useThemeMode()
  return (
    <div
      style={{
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: '.12em',
        textTransform: 'uppercase',
        color: PALETTE[mode].dim,
        margin: '20px 0 8px',
      }}
    >
      {children}
    </div>
  )
}

export function ComposerForm({
  pages,
  onPreview,
  onConfirm,
  onUpload,
}: {
  pages: PageDto[]
  onPreview: (draft: PostDraft) => Promise<PlannedTarget[]>
  onConfirm: (body: CreatePost) => Promise<void>
  onUpload: (file: File, purpose: MediaPurpose) => Promise<MediaUpload>
}) {
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
  const activePages = pages.filter((x) => x.status === 'active')

  const [kind, setKind] = useState<PostKind>('text')
  const [content, setContent] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [firstComment, setFirstComment] = useState('')
  const [media, setMedia] = useState<MediaItem[]>([])
  const [pageIds, setPageIds] = useState<string[]>([])
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('now')
  const [at, setAt] = useState<string | null>(null)
  const [targets, setTargets] = useState<PlannedTarget[] | null>(null)
  const [busy, setBusy] = useState<'preview' | 'confirm' | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Mọi thay đổi bản nháp đều xoá bản xem trước để không xác nhận targets cũ.
  const version = useRef(0)
  const edit = (fn: () => void) => {
    fn()
    version.current += 1
    setTargets(null)
    setError(null)
  }

  const hasMedia = kind === 'photos' || kind === 'video' || kind === 'reel'
  const uploading = media.some((m) => m.status === 'uploading')
  const mediaIds = media.flatMap((m) =>
    m.status === 'done' && m.mediaId ? [m.mediaId] : [],
  )

  const draftInput = {
    kind,
    content,
    linkUrl: kind === 'link' ? linkUrl.trim() || undefined : undefined,
    firstComment: firstComment.trim() ? firstComment : undefined,
    mediaIds: hasMedia ? mediaIds : [],
    pageIds,
    schedule:
      scheduleMode === 'at'
        ? { mode: 'at' as const, at: at ?? undefined }
        : { mode: scheduleMode },
  }

  let draft: PostDraft | null = null
  let validationError: string | null = null
  if (pageIds.length === 0) {
    validationError = 'Chọn ít nhất một trang'
  } else if (scheduleMode === 'at' && !at) {
    validationError = 'Chọn thời điểm đăng'
  } else if (media.some((m) => m.status === 'error')) {
    validationError = 'Có tệp tải lên lỗi, hãy xoá tệp đó'
  } else {
    const parsed = postDraftSchema.safeParse(draftInput)
    if (parsed.success) draft = parsed.data
    else
      validationError =
        parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ'
  }

  const changeKind = (k: PostKind) =>
    edit(() => {
      setKind(k)
      setMedia([])
    })

  const pick = (files: File[]) => {
    const purpose = KIND_PURPOSE[kind]
    if (!purpose || files.length === 0) return
    const chosen = kind === 'photos' ? files : files.slice(0, 1)
    const room = kind === 'photos' ? MAX_PHOTOS - media.length : 1
    const accepted = chosen.slice(0, Math.max(room, 0))
    const items: MediaItem[] = accepted.map((f) => ({
      uid: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: f.name,
      status: 'uploading',
      warnings: [],
    }))
    edit(() =>
      setMedia((cur) => (kind === 'photos' ? [...cur, ...items] : items)),
    )
    accepted.forEach((file, i) => {
      const uid = (items[i] as MediaItem).uid
      const patch = (m: Partial<MediaItem>) =>
        setMedia((cur) => cur.map((x) => (x.uid === uid ? { ...x, ...m } : x)))
      onUpload(file, purpose).then(
        (r) => patch({ status: 'done', mediaId: r.id, warnings: r.warnings }),
        (e: unknown) =>
          patch({
            status: 'error',
            error: e instanceof Error ? e.message : 'Tải lên thất bại',
          }),
      )
    })
  }

  const preview = async () => {
    if (!draft) return
    setBusy('preview')
    setError(null)
    try {
      const v = version.current
      const result = await onPreview(draft)
      if (v === version.current) setTargets(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không xem trước được')
    } finally {
      setBusy(null)
    }
  }

  const confirm = async () => {
    if (!draft || !targets) return
    setBusy('confirm')
    setError(null)
    try {
      await onConfirm({ ...draft, targets })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tạo được bài')
    } finally {
      setBusy(null)
    }
  }

  const panel = {
    flex: '1 1 420px',
    minWidth: 0,
    boxSizing: 'border-box' as const,
    padding: 28,
    borderRadius: 10,
    background: p.panel,
  }

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 20,
        alignItems: 'flex-start',
      }}
    >
      <section aria-label="Soạn nội dung" style={panel}>
        <Label>Loại bài</Label>
        <Radio.Group
          optionType="button"
          value={kind}
          onChange={(e) => changeKind(e.target.value as PostKind)}
          options={(Object.keys(KIND_LABEL) as PostKind[]).map((k) => ({
            label: KIND_LABEL[k],
            value: k,
          }))}
        />

        <Label>
          <label htmlFor="composer-content">Nội dung</label>
        </Label>
        <Input.TextArea
          id="composer-content"
          rows={6}
          value={content}
          placeholder="Hỗ trợ spintax: {Xin chào|Chào bạn}"
          onChange={(e) => edit(() => setContent(e.target.value))}
        />

        {kind === 'link' && (
          <>
            <Label>
              <label htmlFor="composer-link">Link</label>
            </Label>
            <Input
              id="composer-link"
              value={linkUrl}
              placeholder="https://"
              onChange={(e) => edit(() => setLinkUrl(e.target.value))}
            />
          </>
        )}

        {hasMedia && (
          <>
            <Label>
              {kind === 'photos' ? `Ảnh (tối đa ${MAX_PHOTOS})` : 'Tệp'}
            </Label>
            <MediaPicker
              multiple={kind === 'photos'}
              accept={kind === 'photos' ? 'image/*' : 'video/*'}
              items={media}
              onPick={pick}
              onRemove={(uid) =>
                edit(() => setMedia((cur) => cur.filter((m) => m.uid !== uid)))
              }
            />
          </>
        )}

        <Label>
          <label htmlFor="composer-comment">Comment đầu bài</label>
        </Label>
        <Input.TextArea
          id="composer-comment"
          rows={2}
          value={firstComment}
          onChange={(e) => edit(() => setFirstComment(e.target.value))}
        />

        <Label>Trang đăng</Label>
        {activePages.length === 0 ? (
          <div style={{ color: p.muted }}>
            Chưa có trang nào đang hoạt động.
          </div>
        ) : (
          <Checkbox.Group
            value={pageIds}
            onChange={(v) => edit(() => setPageIds(v as string[]))}
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            options={activePages.map((x) => ({ label: x.name, value: x.id }))}
          />
        )}

        <Label>Lịch đăng</Label>
        <Radio.Group
          optionType="button"
          value={scheduleMode}
          onChange={(e) =>
            edit(() => setScheduleMode(e.target.value as ScheduleMode))
          }
          options={[
            { label: 'Đăng ngay', value: 'now' },
            { label: 'Hẹn giờ', value: 'at' },
            { label: 'Theo khung giờ', value: 'slots' },
          ]}
        />
        {scheduleMode === 'at' && (
          <div style={{ marginTop: 12 }}>
            <DatePicker
              showTime={{ format: 'HH:mm' }}
              format="DD/MM/YYYY HH:mm"
              value={at ? isoToPicker(at) : null}
              onChange={(v) => edit(() => setAt(v ? pickerToIso(v) : null))}
            />
          </div>
        )}

        {validationError && (
          <div style={{ marginTop: 20, color: p.rose, fontSize: 13 }}>
            {validationError}
          </div>
        )}
        <div style={{ marginTop: 20 }}>
          <Button
            type="primary"
            shape="round"
            disabled={!draft || uploading}
            loading={busy === 'preview'}
            onClick={preview}
          >
            Xem trước lịch
          </Button>
        </div>
      </section>

      <aside aria-label="Xem trước" style={panel}>
        <SpintaxPreview content={content} />
        <Label>Lịch dự kiến</Label>
        {error && (
          <Alert
            style={{ marginBottom: 12 }}
            type="error"
            showIcon
            message={error}
          />
        )}
        {targets ? (
          <>
            <SchedulePreviewTable targets={targets} pages={pages} />
            <div style={{ marginTop: 16 }}>
              <Button
                type="primary"
                shape="round"
                loading={busy === 'confirm'}
                disabled={busy === 'preview'}
                onClick={confirm}
              >
                Xác nhận
              </Button>
            </div>
          </>
        ) : (
          <div style={{ color: p.muted }}>
            Bấm "Xem trước lịch" để xem giờ đăng và nội dung từng trang.
          </div>
        )}
      </aside>
    </div>
  )
}
