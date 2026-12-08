import type { GraphClient } from '../modules/facebook/graph-client'
import { GraphError } from '../modules/facebook/graph-error'
import type { PublishRepository } from '../modules/posts/publish.repository'

const SKEW_MS = 30_000
const STATUSES = ['scheduled_on_fb', 'published'] as const

/**
 * Comment đầu bài cho target Facebook tự đăng, chạy lúc `comment_due_at`.
 * Đã comment (hoặc bỏ) thì xoá `comment_due_at` để job trùng không comment lại.
 */
export function createPostDueCommentHandler(deps: {
  targets: Pick<PublishRepository, 'getTarget' | 'update'>
  pages: { getPageToken(id: string): Promise<string> }
  settings: { getSchedulingParams(): Promise<{ missedGraceHours: number }> }
  graph: GraphClient
  postComment: (
    graph: GraphClient,
    objectId: string,
    pageToken: string,
    message: string,
  ) => Promise<void>
  now: () => Date
  log: (msg: string) => void
}) {
  const { targets, now, log } = deps

  return async function handle(targetId: string): Promise<void> {
    const t = await targets.getTarget(targetId)
    if (!t || !STATUSES.some((s) => s === t.status)) return
    if (!t.commentDueAt || !t.renderedComment || !t.fbPostId) return
    const t0 = now()
    // Giờ đăng đã đổi về sau: job mới sẽ lo.
    if (t.commentDueAt.getTime() > t0.getTime() + SKEW_MS) return

    const { missedGraceHours } = await deps.settings.getSchedulingParams()
    if (
      t0.getTime() - t.commentDueAt.getTime() >
      missedGraceHours * 3_600_000
    ) {
      await targets.update(t.id, [...STATUSES], {
        commentDueAt: null,
        commentWarning: `Bỏ bình luận: đã quá ${missedGraceHours} giờ sau giờ đăng`,
      })
      log(`target ${t.id} bỏ comment vì quá hạn`)
      return
    }

    try {
      const token = await deps.pages.getPageToken(t.pageId)
      await deps.postComment(deps.graph, t.fbPostId, token, t.renderedComment)
    } catch (err) {
      const detail =
        err instanceof GraphError ? (err.fbMessage ?? err.kind) : 'lỗi không rõ'
      await targets.update(t.id, [...STATUSES], {
        commentDueAt: null,
        commentWarning: `Không đăng được bình luận: ${detail}`,
      })
      log(`target ${t.id} comment lỗi`)
      return
    }
    await targets.update(t.id, [...STATUSES], { commentDueAt: null })
    log(`target ${t.id} đã comment`)
  }
}
