import type { PageDto, PlannedTarget, RenderedCommentItem } from '@tap/shared'
import dayjs from 'dayjs'
import { formatVn, TZ } from '../../../shared/lib/time'
import { ModeTag, Tag, usePalette } from '../../../shared/ui/atoms/design'

function previewCommentsForTarget(t: PlannedTarget): RenderedCommentItem[] {
  if (t.renderedComments && t.renderedComments.length > 0) {
    return t.renderedComments
  }
  if (t.renderedComment && t.renderedComment.trim() !== '') {
    return [{ text: t.renderedComment, mediaId: null, mediaUrl: null }]
  }
  return []
}

export function SchedulePreviewTable({
  targets,
  pages,
  now = new Date(),
}: {
  targets: PlannedTarget[]
  pages: PageDto[]
  now?: Date
}) {
  const p = usePalette()
  const today = dayjs(now).tz(TZ).format('YYYY-MM-DD')
  const when = (iso: string) =>
    formatVn(iso, 'YYYY-MM-DD') === today
      ? `${formatVn(iso, 'HH:mm')} hôm nay`
      : formatVn(iso, 'HH:mm DD/MM')
  return (
    <div>
      {targets.map((t) => {
        const page = pages.find((x) => x.id === t.pageId)
        const comments = previewCommentsForTarget(t)
        const imageCount = comments.filter((c) =>
          Boolean(c.mediaId || c.mediaUrl),
        ).length
        return (
          <div
            key={t.pageId}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 14,
              padding: '12px 0',
              borderTop: `1px solid ${p.rowLine}`,
            }}
          >
            <span
              style={{
                width: 108,
                flex: 'none',
                fontSize: 15,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {when(t.scheduledAt)}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {page?.name ?? t.pageId}
              </div>
              <div
                style={{
                  marginTop: 3,
                  fontSize: 13,
                  color: p.muted,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                {t.renderedContent}
              </div>
              {comments.length > 0 && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '6px 8px',
                    borderRadius: 6,
                    background: p.card2,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 6,
                      alignItems: 'center',
                    }}
                  >
                    <Tag color={p.accentText} bg={p.badgeBg}>
                      {comments.length} comment
                    </Tag>
                    {imageCount > 0 && (
                      <Tag color={p.lilac} bg="rgba(180,163,242,.16)">
                        {imageCount} ảnh
                      </Tag>
                    )}
                  </div>
                  {comments.map((c, idx) => (
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: danh sách xem trước chỉ đọc
                      key={idx}
                      style={{
                        fontSize: 12,
                        color: p.text2,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      <span style={{ color: p.dim, fontWeight: 700 }}>
                        #{idx + 1}{' '}
                      </span>
                      {c.text.trim() !== ''
                        ? c.text
                        : c.mediaId || c.mediaUrl
                          ? '(chỉ ảnh)'
                          : ''}
                      {(c.mediaId || c.mediaUrl) && c.text.trim() !== ''
                        ? ' [kèm ảnh]'
                        : ''}
                    </div>
                  ))}
                </div>
              )}
            </div>
            {page && <ModeTag mode={page.publishMode} />}
          </div>
        )
      })}
    </div>
  )
}
