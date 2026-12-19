import {
  type CreatePost,
  type PageDto,
  type PlannedTarget,
  type PostDraft,
  type PostKind,
  postDraftSchema,
} from '@tap/shared'
import { Alert, DatePicker, Input } from 'antd'
import { type ReactNode, useRef, useState } from 'react'
import { KIND_LABEL } from '../../../shared/lib/labels'
import { isoToPicker, pickerToIso } from '../../../shared/lib/time'
import {
  Choice,
  ChoiceGroup,
  fieldLabelStyle,
  PageAvatar,
  panelStyle,
  Segmented,
  usePalette,
} from '../../../shared/ui/atoms/design'
import {
  CommentDraftList,
  type CommentDraftRow,
  createCommentRow,
  toCommentDraftItems,
} from '../../../shared/ui/molecules/CommentDraftList'
import type { MediaPurpose, MediaUpload } from '../composer.api'
import { type MediaItem, MediaPicker } from './MediaPicker'
import { PoolNote, type PoolSummaries, poolCoverage } from './PoolNote'
import { SchedulePreviewTable } from './SchedulePreviewTable'
import { SpintaxPreview } from './SpintaxPreview'

const KIND_PURPOSE: Partial<Record<PostKind, MediaPurpose>> = {
  photos: 'image',
  video: 'video',
  reel: 'reel',
}
const MAX_PHOTOS = 10

type ScheduleMode = 'now' | 'at' | 'slots'

const SCHEDULE_HINT: Record<ScheduleMode, string> = {
  now: 'Trang đầu đăng ngay, các trang sau giãn cách ngẫu nhiên.',
  at: 'Bắt đầu từ giờ đã chọn, các trang sau giãn cách ngẫu nhiên.',
  slots: 'Mỗi trang lấy khung trống sớm nhất theo khung giờ của trang đó.',
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor?: string
  children: ReactNode
}) {
  const p = usePalette()
  const style = fieldLabelStyle(p)
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {htmlFor ? (
        <label htmlFor={htmlFor} style={style}>
          {label}
        </label>
      ) : (
        <span style={style}>{label}</span>
      )}
      {children}
    </div>
  )
}

export function ComposerForm({
  pages,
  onPreview,
  onConfirm,
  onUpload,
  poolSummaries = {},
  spacingControl,
}: {
  pages: PageDto[]
  /**
   * Ô chỉnh giãn cách giữa các trang (lưu vào cài đặt). `onChanged` xoá lịch
   * xem trước cũ vì nó tính theo giãn cách trước đó.
   */
  spacingControl?: (onChanged: () => void) => ReactNode
  /** Kho hiệu lực theo từng trang (pageId ⇒ tóm tắt), để ghi chú "bốc từ kho". */
  poolSummaries?: PoolSummaries
  onPreview: (draft: PostDraft) => Promise<PlannedTarget[]>
  onConfirm: (body: CreatePost) => Promise<void>
  onUpload: (file: File, purpose: MediaPurpose) => Promise<MediaUpload>
}) {
  const p = usePalette()
  const activePages = pages.filter((x) => x.status === 'active')

  const [kind, setKind] = useState<PostKind>('text')
  const [content, setContent] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [comments, setComments] = useState<CommentDraftRow[]>(() => [
    createCommentRow(),
  ])
  const [media, setMedia] = useState<MediaItem[]>([])
  const [pageIds, setPageIds] = useState<string[]>([])
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('now')
  const [at, setAt] = useState<string | null>(null)
  const [targets, setTargets] = useState<PlannedTarget[] | null>(null)
  const [busy, setBusy] = useState<'preview' | 'confirm' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [seed, setSeed] = useState(0)

  // Mọi thay đổi bản nháp đều xoá bản xem trước để không xác nhận targets cũ.
  const version = useRef(0)
  const edit = (fn: () => void) => {
    fn()
    version.current += 1
    setTargets(null)
    setError(null)
  }

  const hasMedia = kind === 'photos' || kind === 'video' || kind === 'reel'
  const uploading =
    media.some((m) => m.status === 'uploading') ||
    comments.some((c) => Boolean(c.uploading))
  const mediaIds = media.flatMap((m) =>
    m.status === 'done' && m.mediaId ? [m.mediaId] : [],
  )
  const normalizedComments = toCommentDraftItems(comments)
  const commentsHaveError = comments.some((c) => Boolean(c.uploadError))

  const selectedPages = activePages.filter((x) => pageIds.includes(x.id))
  const captionPool = poolCoverage('caption', selectedPages, poolSummaries)
  const commentPool = poolCoverage('comment', selectedPages, poolSummaries)
  const linkPool = poolCoverage('link', selectedPages, poolSummaries)

  const draftInput = {
    kind,
    content,
    linkUrl: kind === 'link' ? linkUrl.trim() || undefined : undefined,
    firstComment: normalizedComments[0]?.text.trim()
      ? normalizedComments[0].text
      : undefined,
    comments: normalizedComments.length > 0 ? normalizedComments : undefined,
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
  } else if (commentsHaveError) {
    validationError = 'Có ảnh bình luận tải lên lỗi, hãy thử lại hoặc gỡ ảnh'
  } else if (kind === 'link' && !draftInput.linkUrl && !linkPool.some) {
    // Trống link chỉ hợp lệ khi có trang được chọn có kho link (bốc một lần cho cả bài).
    validationError = 'Bài link cần linkUrl'
  } else if (kind === 'text' && content.trim() === '' && !captionPool.all) {
    // Trống nội dung chỉ hợp lệ khi mọi trang được chọn đều có kho caption có mục ở chế độ bốc tự động (random / v1).
    validationError = 'Bài văn bản cần nội dung'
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
  const chip = (on: boolean) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    borderRadius: 999,
    fontSize: 14,
    fontWeight: 600,
    border: `1px solid ${on ? p.accent : p.lineStrong}`,
  })

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 20,
        alignItems: 'flex-start',
      }}
    >
      <section
        aria-label="Soạn nội dung"
        style={{
          ...panelStyle(p, 30),
          flex: '3 1 520px',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 26,
        }}
      >
        <Field label="Loại bài">
          <ChoiceGroup label="Loại bài">
            {(Object.keys(KIND_LABEL) as PostKind[]).map((k) => {
              const on = k === kind
              return (
                <Choice
                  key={k}
                  type="radio"
                  name="kind"
                  checked={on}
                  onChange={() => changeKind(k)}
                  style={{
                    ...chip(on),
                    padding: '0 18px',
                    background: on ? p.accent : 'transparent',
                    color: on ? p.onAccent : p.text,
                  }}
                >
                  {KIND_LABEL[k]}
                </Choice>
              )
            })}
          </ChoiceGroup>
        </Field>

        <Field label="Nội dung" htmlFor="composer-content">
          <Input.TextArea
            id="composer-content"
            autoSize={{ minRows: 4, maxRows: 14 }}
            value={content}
            placeholder="{Bữa tối|Cơm tối} 30 phút cho {cả nhà|gia đình bận rộn}."
            onChange={(e) => edit(() => setContent(e.target.value))}
            style={{ padding: '14px 18px', fontSize: 16, lineHeight: 1.6 }}
          />
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              marginTop: 10,
              fontSize: 13,
              color: p.muted,
            }}
          >
            <span>
              Spintax <code style={{ color: p.amber }}>{'{a|b}'}</code> · mỗi
              trang một biến thể
            </span>
            <button
              type="button"
              onClick={() => setSeed((n) => n + 1)}
              style={{
                minHeight: 36,
                padding: '0 16px',
                borderRadius: 999,
                border: `1px solid ${p.lineStrong}`,
                background: 'transparent',
                color: p.text,
                fontFamily: 'inherit',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Xem biến thể khác
            </button>
          </div>
          {content.trim() === '' && <PoolNote coverage={captionPool} />}
        </Field>

        {kind === 'link' && (
          <Field label="Link" htmlFor="composer-link">
            <Input
              id="composer-link"
              size="large"
              value={linkUrl}
              placeholder="https://"
              onChange={(e) => edit(() => setLinkUrl(e.target.value))}
            />
            {linkUrl.trim() === '' && (
              <PoolNote coverage={linkPool} showMissing={false} />
            )}
          </Field>
        )}

        {hasMedia && (
          <Field
            label={kind === 'photos' ? `Ảnh (tối đa ${MAX_PHOTOS})` : 'Media'}
          >
            <MediaPicker
              multiple={kind === 'photos'}
              accept={kind === 'photos' ? 'image/*' : 'video/*'}
              hint={
                kind === 'reel'
                  ? 'Video dọc 9:16, 3 giây đến 15 phút'
                  : kind === 'video'
                    ? 'Một tệp video'
                    : 'Nhiều ảnh, đăng thành một album'
              }
              items={media}
              onPick={pick}
              onRemove={(uid) =>
                edit(() => setMedia((cur) => cur.filter((m) => m.uid !== uid)))
              }
            />
          </Field>
        )}

        <Field label="Comment đầu bài" htmlFor="composer-comment-0">
          <CommentDraftList
            items={comments}
            firstInputId="composer-comment-0"
            placeholder="Không bắt buộc, hỗ trợ spintax, {caption}, {link}"
            onUpload={(file) => onUpload(file, 'image')}
            onChange={(updater) => edit(() => setComments(updater))}
          />
          {normalizedComments.length === 0 && (
            <PoolNote coverage={commentPool} />
          )}
        </Field>

        <Field label="Đăng lên trang">
          {activePages.length === 0 ? (
            <div style={{ color: p.muted }}>
              Chưa có trang nào đang hoạt động.
            </div>
          ) : (
            <ChoiceGroup label="Đăng lên trang">
              {activePages.map((pg) => {
                const on = pageIds.includes(pg.id)
                return (
                  <Choice
                    key={pg.id}
                    type="checkbox"
                    name="pages"
                    checked={on}
                    onChange={() =>
                      edit(() =>
                        setPageIds((cur) =>
                          on ? cur.filter((x) => x !== pg.id) : [...cur, pg.id],
                        ),
                      )
                    }
                    style={{
                      ...chip(on),
                      minHeight: 46,
                      padding: '0 16px 0 6px',
                      background: on ? p.chip : 'transparent',
                      color: p.text,
                    }}
                  >
                    <PageAvatar
                      name={pg.name}
                      pictureUrl={pg.pictureUrl}
                      size={34}
                      round
                    />
                    {pg.name}
                  </Choice>
                )
              })}
            </ChoiceGroup>
          )}
        </Field>

        <Field label="Lịch">
          <Segmented
            label="Lịch"
            value={scheduleMode}
            onChange={(v) => edit(() => setScheduleMode(v))}
            options={[
              { label: 'Đăng ngay', value: 'now' },
              { label: 'Giờ cụ thể', value: 'at' },
              { label: 'Theo khung giờ trang', value: 'slots' },
            ]}
          />
          {scheduleMode === 'at' && (
            <div style={{ marginTop: 12 }}>
              <DatePicker
                size="large"
                showTime={{ format: 'HH:mm' }}
                format="DD/MM/YYYY HH:mm"
                value={at ? isoToPicker(at) : null}
                onChange={(v) => edit(() => setAt(v ? pickerToIso(v) : null))}
              />
            </div>
          )}
          <p
            style={{
              margin: '10px 0 0',
              fontSize: 13,
              color: p.muted,
              lineHeight: 1.5,
            }}
          >
            {SCHEDULE_HINT[scheduleMode]}
          </p>
          {spacingControl && scheduleMode !== 'slots' && pageIds.length > 1 && (
            <div style={{ marginTop: 8 }}>
              {spacingControl(() => edit(() => {}))}
            </div>
          )}
        </Field>
      </section>

      <aside
        aria-label="Xem trước"
        style={{
          flex: '2 1 340px',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <SpintaxPreview
          content={content}
          seed={seed}
          pageName={selectedPages[0]?.name}
        />

        <section aria-label="Lịch dự kiến" style={panelStyle(p, '24px 26px')}>
          <h2
            style={{
              margin: '0 0 8px',
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: '-0.02em',
            }}
          >
            Lịch dự kiến
          </h2>
          {error && (
            <Alert
              style={{ margin: '8px 0 12px' }}
              type="error"
              showIcon
              title={error}
            />
          )}
          {targets ? (
            <SchedulePreviewTable targets={targets} pages={pages} />
          ) : (
            <p style={{ margin: '8px 0 0', color: p.muted, fontSize: 14 }}>
              Bấm "Xem trước lịch" để xem giờ đăng và nội dung từng trang.
            </p>
          )}
          {validationError && !targets && (
            // Còn thiếu thông tin là bình thường khi đang soạn: gợi ý nhẹ, không báo đỏ.
            <div style={{ marginTop: 14, color: p.muted, fontSize: 13 }}>
              {validationError}
            </div>
          )}
          {targets ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={confirm}
              style={bigButton(busy !== null)}
            >
              {busy === 'confirm'
                ? 'Đang tạo...'
                : `Xác nhận ${targets.length} bài`}
            </button>
          ) : (
            <button
              type="button"
              disabled={!draft || uploading || busy !== null}
              onClick={preview}
              style={bigButton(!draft || uploading || busy !== null)}
            >
              {busy === 'preview' ? 'Đang tính lịch...' : 'Xem trước lịch'}
            </button>
          )}
          <p
            style={{
              margin: '10px 0 0',
              fontSize: 12,
              color: p.dim,
              textAlign: 'center',
            }}
          >
            Các trang cách nhau ngẫu nhiên vài phút
          </p>
        </section>
      </aside>
    </div>
  )

  function bigButton(disabled: boolean) {
    return {
      marginTop: 16,
      width: '100%',
      minHeight: 54,
      borderRadius: 999,
      border: 0,
      background: p.accent,
      color: p.onAccent,
      fontFamily: 'inherit',
      fontSize: 16,
      fontWeight: 800,
      cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.5 : 1,
    }
  }
}
