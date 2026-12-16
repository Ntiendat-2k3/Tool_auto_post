import type { GraphClient } from '../modules/facebook/graph-client'
import { GraphError } from '../modules/facebook/graph-error'
import type { PostCommentInput } from '../modules/facebook/publishers'
import type { PublishRepository } from '../modules/posts/publish.repository'
import type { TargetCommentsRepository } from '../modules/posts/target-comments.repository'
import { deliverTargetComments } from './deliver-comments'

/**
 * Rải bù bình luận cho target đã đăng (`status = 'published'` và có `fbPostId`).
 * Chỉ gửi các dòng đang `pending`/`failed` trong `post_target_comments` (không fallback legacy v1).
 */
export function createBackfillCommentHandler(deps: {
  targets: Pick<PublishRepository, 'getTarget' | 'update'>
  pages: { getPageToken(id: string): Promise<string> }
  graph: GraphClient
  postComment: (
    graph: GraphClient,
    objectId: string,
    pageToken: string,
    input: PostCommentInput,
  ) => Promise<{ id: string }>
  targetComments: Pick<
    TargetCommentsRepository,
    'listForTarget' | 'claimAndMark' | 'hasPendingOrFailed'
  >
  resolveMediaPath?: (relative: string) => string
  sleep?: (ms: number) => Promise<void>
  commentGapMs?: number
  now: () => Date
  log: (msg: string) => void
}) {
  const { targets, now, log } = deps

  return async function handle(targetId: string): Promise<void> {
    const t = await targets.getTarget(targetId)
    if (t?.status !== 'published' || !t.fbPostId) return
    const hasPending = await deps.targetComments.hasPendingOrFailed(t.id)
    if (!hasPending) return

    let token: string
    try {
      token = await deps.pages.getPageToken(t.pageId)
    } catch (err) {
      const detail =
        err instanceof GraphError ? (err.fbMessage ?? err.kind) : 'lỗi không rõ'
      await targets.update(t.id, ['published'], {
        commentWarning: `Không đăng được bình luận bù: ${detail}`,
      })
      log(`target ${t.id} backfill comment lỗi: ${detail}`)
      return
    }

    const result = await deliverTargetComments(
      {
        graph: deps.graph,
        postComment: deps.postComment,
        targetComments: deps.targetComments,
        targets,
        targetStatuses: ['published'],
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
        legacyRenderedComment: null,
      },
    )

    if (
      result.failed === 0 &&
      result.commentWarning === null &&
      result.posted > 0
    ) {
      await targets.update(t.id, ['published'], { commentWarning: null })
    }

    log(
      result.failed > 0
        ? `target ${t.id} backfill comment lỗi (${result.posted}/${result.total})`
        : `target ${t.id} đã backfill ${result.posted} comment`,
    )
  }
}
