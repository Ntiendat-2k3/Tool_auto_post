import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PostKind, TargetStatus } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import type {
  PublishPatch,
  PublishTarget,
} from '../modules/posts/publish.repository'
import type { TargetCommentRow } from '../modules/posts/target-comments.repository'
import { createPostDueCommentHandler } from './post-due-comment'

const AT = new Date('2026-12-08T10:00:00Z')
const DUE = new Date(AT.getTime() + 2 * 60_000)

const dir = mkdtempSync(join(tmpdir(), 'pdc-'))
const imgName = 'silent.jpg'
writeFileSync(join(dir, imgName), 'img')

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
    const postComment = vi.fn(async () => ({ id: 'c1' }))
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

  it('target chỉ có ảnh comment (renderedComment = null) vẫn gửi comment và xoá commentDueAt', async () => {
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
      renderedComment: null,
      note: null,
      fbPostId: 'P_9',
      commentDueAt: DUE,
    }
    const comments: TargetCommentRow[] = [
      {
        id: 'c1',
        targetId: 't1',
        orderIndex: 0,
        text: '',
        mediaId: 'm1',
        mediaPath: imgName,
        status: 'pending',
        fbCommentId: null,
        postedAt: null,
        errorCode: null,
        errorMessage: null,
        createdAt: AT,
        updatedAt: AT,
      },
    ]
    const postComment = vi.fn(async () => ({ id: 'fb_c1' }))
    const handle = createPostDueCommentHandler({
      targets: {
        getTarget: async () => ({ ...row }),
        update: async (_id, statuses, patch) => {
          if (!statuses.includes(row.status)) return false
          Object.assign(row, patch)
          return true
        },
      },
      targetComments: {
        listForTarget: async () => comments,
        hasPendingOrFailed: async () =>
          comments.some((c) => c.status === 'pending' || c.status === 'failed'),
        claimAndMark: async (id, expected, patch) => {
          const item = comments.find((c) => c.id === id)
          if (!item || !expected.includes(item.status)) return false
          Object.assign(item, patch)
          return true
        },
      },
      resolveMediaPath: (rel) => join(dir, rel),
      commentGapMs: 0,
      pages: { getPageToken: async () => 'tok' },
      settings: { getSchedulingParams: async () => ({ missedGraceHours: 6 }) },
      graph: {} as never,
      postComment,
      now: () => DUE,
      log: () => {},
    })

    await handle('t1')
    expect(postComment).toHaveBeenCalledWith(expect.anything(), 'P_9', 'tok', {
      message: '',
      mediaPath: join(dir, imgName),
    })
    expect(comments[0]?.status).toBe('posted')
    expect(comments[0]?.fbCommentId).toBe('fb_c1')
    expect(row.commentDueAt).toBeNull()
  })

  it('quá hạn missedGraceHours thì huỷ comment đang chờ và xoá commentDueAt', async () => {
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
      renderedComment: null,
      note: null,
      fbPostId: 'P_9',
      commentDueAt: DUE,
    }
    const cancelPending = vi.fn(async () => 1)
    const postComment = vi.fn(async () => ({ id: 'fb_c1' }))
    const handle = createPostDueCommentHandler({
      targets: {
        getTarget: async () => ({ ...row }),
        update: async (_id, statuses, patch) => {
          if (!statuses.includes(row.status)) return false
          Object.assign(row, patch)
          return true
        },
      },
      targetComments: {
        listForTarget: async () => [],
        hasPendingOrFailed: async () => true,
        claimAndMark: async () => false,
        cancelPending,
      },
      pages: { getPageToken: async () => 'tok' },
      settings: { getSchedulingParams: async () => ({ missedGraceHours: 6 }) },
      graph: {} as never,
      postComment,
      now: () => new Date(DUE.getTime() + 7 * 3_600_000),
      log: () => {},
    })

    await handle('t1')
    expect(cancelPending).toHaveBeenCalledWith('t1')
    expect(postComment).not.toHaveBeenCalled()
    expect(row.commentDueAt).toBeNull()
    expect(row.commentWarning).toContain('quá 6 giờ')
  })
})
