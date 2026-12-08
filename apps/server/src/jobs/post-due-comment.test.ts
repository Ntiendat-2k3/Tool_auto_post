import type { PostKind, TargetStatus } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import type {
  PublishPatch,
  PublishTarget,
} from '../modules/posts/publish.repository'
import { createPostDueCommentHandler } from './post-due-comment'

const AT = new Date('2026-12-08T10:00:00Z')
const DUE = new Date(AT.getTime() + 2 * 60_000)

describe('post-due-comment', () => {
  it('target scheduled_on_fb chưa comment: comment lên fb_post_id rồi xoá comment_due_at', async () => {
    const row: PublishTarget & PublishPatch = {
      id: 't1',
      postId: 'post1',
      pageId: 'p1',
      kind: 'text' as PostKind,
      linkUrl: null,
      scheduledAt: AT,
      originalScheduledAt: AT,
      status: 'scheduled_on_fb' as TargetStatus,
      attempts: 1,
      renderedContent: 'x',
      renderedComment: 'bình luận',
      note: null,
      fbPostId: 'P_9',
      commentDueAt: DUE,
    }
    const postComment = vi.fn(async () => {})
    const handle = createPostDueCommentHandler({
      targets: {
        getTarget: async () => ({ ...row }),
        update: async (_id, statuses, patch) => {
          if (!statuses.includes(row.status)) return false
          Object.assign(row, patch)
          return true
        },
      },
      pages: { getPageToken: async () => 'tok' },
      settings: { getSchedulingParams: async () => ({ missedGraceHours: 6 }) },
      graph: {} as never,
      postComment,
      now: () => DUE,
      log: () => {},
    })
    await handle('t1')
    expect(postComment).toHaveBeenCalledWith(
      expect.anything(),
      'P_9',
      'tok',
      'bình luận',
    )
    expect(row.commentDueAt).toBeNull()
    expect(row.commentWarning).toBeUndefined()
  })
})
