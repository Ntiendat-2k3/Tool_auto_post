import type { PostKind, TargetStatus } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { fakeGraph } from '../modules/facebook/publishers/fake-graph'
import type {
  PublishPatch,
  PublishTarget,
} from '../modules/posts/publish.repository'
import { createConfirmFbPublishedHandler } from './confirm-fb-published'

const AT = new Date('2026-12-08T10:00:00Z')

describe('confirm-fb-published', () => {
  it('is_published:true thì published, published_at = scheduled_at, lưu permalink', async () => {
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
      commentDueAt: null,
    }
    const { graph, calls } = fakeGraph(() => ({
      is_published: true,
      permalink_url: 'https://fb/P_9',
    }))
    const confirmAgain = vi.fn(async () => {})
    const raiseAlert = vi.fn(async () => {})
    const handle = createConfirmFbPublishedHandler({
      targets: {
        getTarget: async () => ({ ...row }),
        update: async (_id, statuses, patch) => {
          if (!statuses.includes(row.status)) return false
          Object.assign(row, patch)
          return true
        },
      },
      pages: { getPageToken: async () => 'tok' },
      graph,
      confirmAgain,
      raiseAlert,
      now: () => new Date(AT.getTime() + 5 * 60_000),
      log: () => {},
    })
    await handle({ targetId: 't1', attempt: 1 })
    expect(calls[0]).toMatchObject({
      method: 'get',
      path: '/P_9',
      body: { fields: 'is_published,permalink_url' },
    })
    expect(row.status).toBe('published')
    expect(row.publishedAt).toEqual(AT)
    expect(row.permalink).toBe('https://fb/P_9')
    expect(confirmAgain).not.toHaveBeenCalled()
    expect(raiseAlert).not.toHaveBeenCalled()
  })
})
