import type { GraphClient } from '../modules/facebook/graph-client'
import { GraphError } from '../modules/facebook/graph-error'
import type { PostCommentInput } from '../modules/facebook/publishers'
import type { PublishRepository } from '../modules/posts/publish.repository'
import type { TargetCommentsRepository } from '../modules/posts/target-comments.repository'
import { deliverTargetComments } from './deliver-comments'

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
    input: PostCommentInput,
  ) => Promise<{ id: string }>
  targetComments?: Pick<
    TargetCommentsRepository,
    'listForTarget' | 'claimAndMark' | 'hasPendingOrFailed'
  > &
    Partial<Pick<TargetCommentsRepository, 'cancelPending'>>
  resolveMediaPath?: (relative: string) => string
  sleep?: (ms: number) => Promise<void>
  commentGapMs?: number
  now: () => Date
  log: (msg: string) => void
}) {
  const { targets, now, log } = deps

  return async function handle(targetId: string): Promise<void> {
    const t = await targets.getTarget(targetId)
    if (!t || !STATUSES.some((s) => s === t.status)) return
    if (!t.commentDueAt || !t.fbPostId) return
    const hasComments =
      Boolean(t.renderedComment) ||
      ((await deps.targetComments?.hasPendingOrFailed(t.id)) ?? false)
    if (!hasComments) return
    const t0 = now()
    // Giờ đăng đã đổi về sau: job mới sẽ lo.
    if (t.commentDueAt.getTime() > t0.getTime() + SKEW_MS) return

    const { missedGraceHours } = await deps.settings.getSchedulingParams()
    if (
      t0.getTime() - t.commentDueAt.getTime() >
      missedGraceHours * 3_600_000
    ) {
      await deps.targetComments?.cancelPending?.(t.id)
      await targets.update(t.id, [...STATUSES], {
        commentDueAt: null,
        commentWarning: `Bỏ bình luận: đã quá ${missedGraceHours} giờ sau giờ đăng`,
      })
      log(`target ${t.id} bỏ comment vì quá hạn`)
      return
    }

    let token: string
    try {
      token = await deps.pages.getPageToken(t.pageId)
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

    const result = await deliverTargetComments(
      {
        graph: deps.graph,
        postComment: deps.postComment,
        targetComments: deps.targetComments,
        targets,
        targetStatuses: [...STATUSES],
        resolveMediaPath: deps.resolveMediaPath,
        sleep: deps.sleep,
        commentGapMs: deps.commentGapMs,
        now,
        log,
      },
      {
        targetId: t.id,
        pageId: t.pageId,
        fbPostId: t.fbPostId,
        pageToken: token,
        legacyRenderedComment: t.renderedComment,
      },
    )
    await targets.update(t.id, [...STATUSES], { commentDueAt: null })
    log(
      result.failed > 0
        ? `target ${t.id} comment lỗi (${result.posted}/${result.total})`
        : `target ${t.id} đã comment`,
    )
  }
}
