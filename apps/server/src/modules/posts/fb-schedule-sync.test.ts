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
})
