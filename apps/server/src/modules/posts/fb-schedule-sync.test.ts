import type { TargetStatus } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { GraphError } from '../facebook/graph-error'
import { fakeGraph } from '../facebook/publishers/fake-graph'
import { createFbScheduleSync } from './fb-schedule-sync'
import type { TargetRow, TargetsRepository } from './targets.repository'
import { createTargetsService } from './targets.service'

const NOW = new Date('2026-12-08T10:00:00Z')
const min = (n: number) => new Date(NOW.getTime() + n * 60_000)

function row(id: string, status: TargetStatus, over: Partial<TargetRow> = {}) {
  return {
    id,
    postId: 'post1',
    pageId: 'p1',
    pageName: 'Trang 1',
    kind: 'text',
    scheduledAt: min(120),
    originalScheduledAt: min(120),
    status,
    attempts: 1,
    renderedContent: 'xin chào',
    renderedComment: null,
    fbPostId: `fb_${id}`,
    permalink: null,
    errorCode: null,
    errorMessage: null,
    commentWarning: null,
    note: null,
    publishedAt: null,
    ...over,
  } satisfies TargetRow
}

function setup(rows: TargetRow[], failDelete: string[] = []) {
  const store = new Map(rows.map((r) => [r.id, { ...r }]))
  const targets: TargetsRepository = {
    list: async ({ pageId, status }) =>
      [...store.values()].filter(
        (r) =>
          (!pageId || r.pageId === pageId) && (!status || r.status === status),
      ),
    get: async (id) => store.get(id) ?? null,
    updateIf: async (id, statuses, patch) => {
      const r = store.get(id)
      if (!r || !statuses.includes(r.status)) return false
      Object.assign(r, patch)
      return true
    },
    upcoming: async () => [],
    recentPublished: async () => [],
    removeFromQueue: async () => [],
    failedCount: async () => 0,
  }
  const { graph, calls } = fakeGraph((c) => {
    if (c.method === 'delete' && failDelete.some((id) => c.path === `/${id}`))
      throw new GraphError('other', 'x', { fbMessage: 'không xoá được' })
    return { success: true }
  })
  const jobs = {
    enqueue: vi.fn(async (_id: string, _at: Date) => {}),
    dueComment: vi.fn(async () => {}),
    confirm: vi.fn(async () => {}),
  }
  const sync = createFbScheduleSync({
    graph,
    targets,
    pages: {
      getPageToken: async () => 'tok',
      getPublishMode: async () => 'facebook',
    },
    jobs,
    now: () => new Date(NOW),
  })
  return { store, targets, sync, jobs, calls }
}

describe('fb-schedule-sync', () => {
  it('đổi trang về tool có 2 bài hẹn: xoá được thì queued, xoá lỗi thì giữ scheduled_on_fb và báo lỗi', async () => {
    const s = setup(
      [row('a', 'scheduled_on_fb'), row('b', 'scheduled_on_fb')],
      ['fb_b'],
    )
    const r = await s.sync.onPublishModeChange({
      pageId: 'p1',
      from: 'facebook',
      to: 'tool',
    })
    expect(s.calls.map((c) => [c.method, c.path])).toEqual([
      ['delete', '/fb_a'],
      ['delete', '/fb_b'],
    ])
    expect(s.store.get('a')).toMatchObject({ status: 'queued', fbPostId: null })
    expect(s.jobs.enqueue).toHaveBeenCalledWith('a', min(120))
    expect(s.store.get('b')).toMatchObject({
      status: 'scheduled_on_fb',
      fbPostId: 'fb_b',
    })
    expect(r.failed).toEqual([{ id: 'b', error: 'không xoá được' }])
  })

  it('huỷ target scheduled_on_fb qua targets.service: xoá trên Facebook rồi cancelled', async () => {
    const s = setup([row('a', 'scheduled_on_fb')])
    const svc = createTargetsService({
      targets: s.targets,
      posts: { get: async () => null },
      pages: { list: async () => [] },
      enqueue: s.jobs.enqueue,
      rules: { getEffectiveRule: async () => null },
      busyByPage: async () => ({}),
      fbSync: s.sync,
      now: () => new Date(NOW),
    })
    const out = await svc.cancel('a')
    expect(s.calls).toEqual([{ method: 'delete', path: '/fb_a', token: 'tok' }])
    expect(out.status).toBe('cancelled')
  })

  it('fbSync.update với comment chỉ ảnh vẫn tính commentDueAt, gọi jobs.dueComment và replacePending', async () => {
    const replacePending = vi.fn(async () => [])
    const cancelPending = vi.fn(async () => 0)
    const hasPendingOrFailed = vi.fn(async () => true)
    const targetRow = row('a', 'scheduled_on_fb')
    const store = new Map([['a', targetRow]])
    const targets: TargetsRepository & {
      commentDueAt?: Date | null
    } = {
      list: async () => [...store.values()],
      get: async (id) => store.get(id) ?? null,
      updateIf: async (id, statuses, patch) => {
        const r = store.get(id)
        if (!r || !statuses.includes(r.status)) return false
        Object.assign(r, patch)
        return true
      },
      upcoming: async () => [],
      recentPublished: async () => [],
      removeFromQueue: async () => [],
      failedCount: async () => 0,
    }
    const { graph } = fakeGraph(() => ({ success: true }))
    const jobs = {
      enqueue: vi.fn(async () => {}),
      dueComment: vi.fn(async () => {}),
      confirm: vi.fn(async () => {}),
    }
    const sync = createFbScheduleSync({
      graph,
      targets,
      pages: {
        getPageToken: async () => 'tok',
        getPublishMode: async () => 'facebook',
      },
      jobs,
      targetComments: {
        replacePending,
        cancelPending,
        hasPendingOrFailed,
      },
      now: () => new Date(NOW),
    })

    await sync.update(targetRow, {
      comments: [{ text: '', mediaId: 'm1' }],
    })
    expect(replacePending).toHaveBeenCalledWith('a', [
      { text: '', mediaId: 'm1' },
    ])
    expect(targetRow.renderedComment).toBe('')
    expect(jobs.dueComment).toHaveBeenCalledTimes(1)
    expect(
      (targetRow as TargetRow & { commentDueAt?: Date | null }).commentDueAt,
    ).toBeInstanceOf(Date)

    // Đổi giờ bài hẹn có comment ảnh-chỉ (renderedComment = '') vẫn recompute commentDueAt
    const newAt = min(180)
    await sync.update(targetRow, { scheduledAt: newAt })
    expect(jobs.dueComment).toHaveBeenCalledTimes(2)
    expect(jobs.confirm).toHaveBeenCalledTimes(1)

    // Xoá hết comments thì commentDueAt = null và không gọi thêm dueComment
    await sync.update(targetRow, { comments: [] })
    expect(replacePending).toHaveBeenLastCalledWith('a', [])
    expect(targetRow.renderedComment).toBeNull()
    expect(
      (targetRow as TargetRow & { commentDueAt?: Date | null }).commentDueAt,
    ).toBeNull()
    expect(jobs.dueComment).toHaveBeenCalledTimes(2)
  })

  it('fbSync.cancel gọi cancelPending sau khi xoá trên Facebook; xoá lỗi thì không huỷ comments', async () => {
    const replacePending = vi.fn(async () => [])
    const cancelPending = vi.fn(async () => 1)
    const hasPendingOrFailed = vi.fn(async () => true)
    const rowA = row('a', 'scheduled_on_fb')
    const rowB = row('b', 'scheduled_on_fb')
    const store = new Map([
      ['a', rowA],
      ['b', rowB],
    ])
    const targets: TargetsRepository = {
      list: async () => [...store.values()],
      get: async (id) => store.get(id) ?? null,
      updateIf: async (id, statuses, patch) => {
        const r = store.get(id)
        if (!r || !statuses.includes(r.status)) return false
        Object.assign(r, patch)
        return true
      },
      upcoming: async () => [],
      recentPublished: async () => [],
      removeFromQueue: async () => [],
      failedCount: async () => 0,
    }
    const { graph } = fakeGraph((c) => {
      if (c.method === 'delete' && c.path === '/fb_b') {
        throw new GraphError('other', 'x', { fbMessage: 'fb err' })
      }
      return { success: true }
    })
    const sync = createFbScheduleSync({
      graph,
      targets,
      pages: {
        getPageToken: async () => 'tok',
        getPublishMode: async () => 'facebook',
      },
      jobs: {
        enqueue: vi.fn(async () => {}),
        dueComment: vi.fn(async () => {}),
        confirm: vi.fn(async () => {}),
      },
      targetComments: {
        replacePending,
        cancelPending,
        hasPendingOrFailed,
      },
      now: () => new Date(NOW),
    })

    await expect(sync.cancel(rowB)).rejects.toThrow()
    expect(cancelPending).not.toHaveBeenCalled()

    await sync.cancel(rowA)
    expect(cancelPending).toHaveBeenCalledWith('a')
  })
})
