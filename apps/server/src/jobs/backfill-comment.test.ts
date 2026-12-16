import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PostKind, TargetStatus } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { GraphError } from '../modules/facebook/graph-error'
import type {
  PublishPatch,
  PublishTarget,
} from '../modules/posts/publish.repository'
import type { TargetCommentRow } from '../modules/posts/target-comments.repository'
import { createBackfillCommentHandler } from './backfill-comment'

const AT = new Date('2026-12-16T04:00:00Z')
const dir = mkdtempSync(join(tmpdir(), 'bfc-'))
const imgName = 'promo.jpg'
writeFileSync(join(dir, imgName), 'img')

function makeTarget(
  over: Partial<PublishTarget & PublishPatch> = {},
): PublishTarget & PublishPatch {
  return {
    id: 't1',
    postId: 'post1',
    pageId: 'p1',
    kind: 'text' as PostKind,
    linkUrl: null,
    scheduledAt: AT,
    originalScheduledAt: AT,
    status: 'published' as TargetStatus,
    attempts: 1,
    renderedContent: 'x',
    renderedComment: 'legacy comment',
    note: null,
    fbPostId: 'P_123',
    commentDueAt: null,
    ...over,
  }
}

function makeComment(
  id: string,
  orderIndex: number,
  over: Partial<TargetCommentRow> = {},
): TargetCommentRow {
  return {
    id,
    targetId: 't1',
    orderIndex,
    text: `Comment ${orderIndex}`,
    mediaId: null,
    mediaPath: null,
    status: 'pending',
    fbCommentId: null,
    postedAt: null,
    errorCode: null,
    errorMessage: null,
    createdAt: AT,
    updatedAt: AT,
    ...over,
  }
}

describe('backfill-comment', () => {
  it('gửi toàn bộ comment pending (gồm cả comment có ảnh) cho target published có fbPostId', async () => {
    const row = makeTarget({ commentWarning: 'Lỗi cũ' })
    const comments: TargetCommentRow[] = [
      makeComment('c1', 0, { text: 'Tầng 1' }),
      makeComment('c2', 1, { text: '', mediaId: 'm1', mediaPath: imgName }),
    ]
    const postComment = vi
      .fn()
      .mockResolvedValueOnce({ id: 'fb_c1' })
      .mockResolvedValueOnce({ id: 'fb_c2' })

    const handle = createBackfillCommentHandler({
      targets: {
        getTarget: async () => ({ ...row }),
        update: async (_id, statuses, patch) => {
          if (!statuses.includes(row.status)) return false
          Object.assign(row, patch)
          return true
        },
      },
      pages: { getPageToken: async () => 'tok' },
      graph: {} as never,
      postComment,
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
      now: () => AT,
      log: () => {},
    })

    await handle('t1')

    expect(postComment).toHaveBeenCalledTimes(2)
    expect(postComment).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      'P_123',
      'tok',
      'Tầng 1',
    )
    expect(postComment).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      'P_123',
      'tok',
      { message: '', mediaPath: join(dir, imgName) },
    )
    expect(comments[0]).toMatchObject({
      status: 'posted',
      fbCommentId: 'fb_c1',
    })
    expect(comments[1]).toMatchObject({
      status: 'posted',
      fbCommentId: 'fb_c2',
    })
    expect(row.commentWarning).toBeNull()
  })

  it('bỏ qua sớm khi target chưa published hoặc thiếu fbPostId', async () => {
    const getPageToken = vi.fn(async () => 'tok')
    const postComment = vi.fn(async () => ({ id: 'c1' }))
    const targetA = makeTarget({ status: 'queued' })
    const targetB = makeTarget({ fbPostId: null })

    for (const current of [targetA, targetB]) {
      const handle = createBackfillCommentHandler({
        targets: {
          getTarget: async () => ({ ...current }),
          update: async () => true,
        },
        pages: { getPageToken },
        graph: {} as never,
        postComment,
        targetComments: {
          listForTarget: async () => [makeComment('c1', 0)],
          hasPendingOrFailed: async () => true,
          claimAndMark: async () => true,
        },
        now: () => AT,
        log: () => {},
      })
      await handle('t1')
    }

    expect(getPageToken).not.toHaveBeenCalled()
    expect(postComment).not.toHaveBeenCalled()
  })

  it('không fallback gửi legacyRenderedComment khi post_target_comments không còn dòng pending/failed', async () => {
    const getPageToken = vi.fn(async () => 'tok')
    const postComment = vi.fn(async () => ({ id: 'c1' }))
    const row = makeTarget({ renderedComment: 'comment v1 cũ' })

    const handle = createBackfillCommentHandler({
      targets: {
        getTarget: async () => ({ ...row }),
        update: async () => true,
      },
      pages: { getPageToken },
      graph: {} as never,
      postComment,
      targetComments: {
        listForTarget: async () => [],
        hasPendingOrFailed: async () => false,
        claimAndMark: async () => false,
      },
      now: () => AT,
      log: () => {},
    })

    await handle('t1')
    expect(getPageToken).not.toHaveBeenCalled()
    expect(postComment).not.toHaveBeenCalled()
  })

  it('lỗi getPageToken thì ghi commentWarning lên target published', async () => {
    const row = makeTarget()
    const postComment = vi.fn(async () => ({ id: 'c1' }))

    const handle = createBackfillCommentHandler({
      targets: {
        getTarget: async () => ({ ...row }),
        update: async (_id, statuses, patch) => {
          if (!statuses.includes(row.status)) return false
          Object.assign(row, patch)
          return true
        },
      },
      pages: {
        getPageToken: async () => {
          throw new GraphError('token', 'Token hết hạn', {
            fbMessage: 'Session expired',
          })
        },
      },
      graph: {} as never,
      postComment,
      targetComments: {
        listForTarget: async () => [makeComment('c1', 0)],
        hasPendingOrFailed: async () => true,
        claimAndMark: async () => false,
      },
      now: () => AT,
      log: () => {},
    })

    await handle('t1')
    expect(postComment).not.toHaveBeenCalled()
    expect(row.commentWarning).toContain('Session expired')
  })

  it('lỗi Graph khi gửi comment thì đánh dấu failed và tổng hợp commentWarning', async () => {
    const row = makeTarget()
    const comments: TargetCommentRow[] = [
      makeComment('c1', 0, { text: 'OK' }),
      makeComment('c2', 1, { text: 'Lỗi' }),
    ]
    const postComment = vi
      .fn()
      .mockResolvedValueOnce({ id: 'fb_c1' })
      .mockRejectedValueOnce(
        new GraphError('other', 'Spam', { code: 368, fbMessage: 'Bị chặn' }),
      )

    const handle = createBackfillCommentHandler({
      targets: {
        getTarget: async () => ({ ...row }),
        update: async (_id, statuses, patch) => {
          if (!statuses.includes(row.status)) return false
          Object.assign(row, patch)
          return true
        },
      },
      pages: { getPageToken: async () => 'tok' },
      graph: {} as never,
      postComment,
      targetComments: {
        listForTarget: async () => comments,
        hasPendingOrFailed: async () => true,
        claimAndMark: async (id, expected, patch) => {
          const item = comments.find((c) => c.id === id)
          if (!item || !expected.includes(item.status)) return false
          Object.assign(item, patch)
          return true
        },
      },
      commentGapMs: 0,
      now: () => AT,
      log: () => {},
    })

    await handle('t1')
    expect(comments[0]?.status).toBe('posted')
    expect(comments[1]).toMatchObject({
      status: 'failed',
      errorCode: '368',
      errorMessage: 'Bị chặn',
    })
    expect(row.commentWarning).toContain('Đã đăng 1/2 comment')
  })
})
