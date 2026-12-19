import type { TargetDto } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../../app'
import type { AlertsService } from '../alerts/alerts.service'
import { createGroupsService } from '../groups/groups.service'
import { createHealthService } from '../health/health.service'
import type { InboxService } from '../inbox/inbox.service'
import type { MediaCleanup } from '../media/cleanup'
import { createMediaService } from '../media/media.service'
import { createPagesService } from '../pages/pages.service'
import type { PoolsRepository } from '../pools/pools.repository'
import { createPoolsService } from '../pools/pools.service'
import { createRulesService } from '../rules/rules.service'
import { createSettingsService } from '../settings/settings.service'
import { createPostsService } from './posts.service'
import type { TargetRow, TargetsRepository } from './targets.repository'
import { createTargetsService } from './targets.service'

const NOW = new Date('2026-12-16T04:00:00Z')
const MEDIA_ID = '11111111-1111-4111-8111-111111111111'
const headers = { host: '127.0.0.1:3000' }
const jsonHeaders = { ...headers, 'content-type': 'application/json' }

const unused = async () => {
  throw new Error('không dùng')
}

function createTestHarness() {
  const settings = createSettingsService({
    repo: { getAll: async () => ({}), setMany: async () => {} },
    cipher: { encrypt: (s) => s, decrypt: (s) => s },
  })
  const pages = createPagesService({
    repo: {
      list: async () => [],
      get: async () => null,
      getMany: async () => [],
      upsertMany: async () => {},
      setStatus: async () => {},
      setPublishMode: async () => {},
    },
    rules: {
      getOwnerRule: async () => null,
      listPageRules: async () => ({}),
      upsertMany: async () => {},
      deleteOwner: async () => {},
    },
    graph: { get: unused, post: unused, postRaw: unused, delete: unused },
    cipher: { encrypt: (s) => s, decrypt: (s) => s },
    settings,
  })

  const row1: TargetRow = {
    id: 't1',
    postId: 'post1',
    pageId: 'p1',
    pageName: 'Trang 1',
    kind: 'text',
    scheduledAt: NOW,
    originalScheduledAt: NOW,
    status: 'published',
    attempts: 1,
    renderedContent: 'Caption bài viết',
    renderedComment: null,
    comments: [],
    fbPostId: 'fb_post_1',
    permalink: null,
    errorCode: null,
    errorMessage: null,
    commentWarning: null,
    note: null,
    publishedAt: NOW,
  }
  const row2: TargetRow = {
    ...row1,
    id: 't2',
    status: 'queued',
    fbPostId: null,
    publishedAt: null,
    comments: [
      {
        id: 'tc-1',
        targetId: 't2',
        orderIndex: 0,
        text: 'Chờ đăng',
        mediaId: MEDIA_ID,
        mediaUrl: `/api/media/${MEDIA_ID}/file`,
        status: 'pending',
        fbCommentId: null,
        postedAt: null,
        errorCode: null,
        errorMessage: null,
      },
    ],
  }

  const store = new Map<string, TargetRow>([
    ['t1', row1],
    ['t2', row2],
  ])
  const targetsRepo: TargetsRepository = {
    removeFromQueue: vi.fn(async (ids: string[]) => ids.slice(0, 1)),
    list: async () => [...store.values()],
    get: async (id) => store.get(id) ?? null,
    getMany: async (ids) =>
      ids
        .map((id) => store.get(id))
        .filter((x): x is TargetRow => x !== undefined),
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

  const insertMany = vi.fn(async (rows) => {
    for (const r of rows) {
      const target = store.get(r.targetId)
      if (target) {
        target.comments = [
          ...(target.comments ?? []),
          {
            id: 'c-new',
            targetId: r.targetId,
            orderIndex: r.orderIndex,
            text: r.text,
            mediaId: r.mediaId ?? null,
            mediaUrl: r.mediaId ? `/api/media/${r.mediaId}/file` : null,
            status: 'pending',
            fbCommentId: null,
            postedAt: null,
            errorCode: null,
            errorMessage: null,
          },
        ]
      }
    }
    return []
  })
  const replacePending = vi.fn(async (targetId, rows) => {
    const target = store.get(targetId)
    if (target) {
      target.comments = rows.map(
        (r: { text: string; mediaId?: string | null }, idx: number) => ({
          id: `rep-${idx}`,
          targetId,
          orderIndex: idx,
          text: r.text,
          mediaId: r.mediaId ?? null,
          mediaUrl: r.mediaId ? `/api/media/${r.mediaId}/file` : null,
          status: 'pending' as const,
          fbCommentId: null,
          postedAt: null,
          errorCode: null,
          errorMessage: null,
        }),
      )
    }
    return []
  })

  const enqueueBackfill = vi.fn(async () => {})

  const targetsService = createTargetsService({
    targets: targetsRepo,
    posts: {
      get: async () => ({
        content: 'Post {A|B}',
        firstComment: null,
        linkUrl: 'https://a.vn',
        comments: [{ text: 'Cmt {caption}', mediaId: MEDIA_ID }],
      }),
      getMedia: async (ids) =>
        ids.map((id) => ({
          id,
          kind: 'image' as const,
          postId: null,
          deletedAt: null,
        })),
    },
    pages,
    enqueue: async () => {},
    enqueueBackfill,
    rules: { getEffectiveRule: async () => null },
    busyByPage: async () => ({}),
    targetComments: {
      listForTarget: async (id) =>
        (store.get(id)?.comments ?? []).map((c) => ({
          ...c,
          mediaPath: null,
          postedAt: null,
          createdAt: NOW,
          updatedAt: NOW,
        })),
      listForTargets: async (ids) => {
        const out: Record<string, never[]> = {}
        for (const id of ids) out[id] = []
        return out
      },
      insertMany,
      replacePending,
      cancelPending: async () => 0,
      hasPendingOrFailed: async () => false,
      claimAndMark: async () => false,
      maxOrderIndex: async () => -1,
    },
    now: () => NOW,
    rng: () => 0.99,
  })

  const app = createApp({
    inbox: {} as InboxService,
    telegram: {
      settings,
      client: () => ({ getUpdates: async () => [], send: async () => {} }),
    },
    health: createHealthService({ pingDb: async () => {} }),
    settings,
    pages,
    groups: createGroupsService({
      repo: {
        list: async () => [],
        get: async () => null,
        findByName: async () => null,
        create: unused,
        rename: unused,
        remove: unused,
        assignPages: unused,
      },
      existingPageIds: async () => [],
    }),
    rules: createRulesService({
      repo: {
        getEffectiveRule: async () => null,
        getEffectiveWithSource: async () => null,
        getOwnerRule: async () => null,
        listPageRules: async () => ({}),
        upsertMany: async () => {},
        deleteOwner: async () => {},
        setGlobal: async () => {},
        deleteGlobal: async () => {},
        getGlobal: async () => null,
      },
      existingOwnerIds: async () => [],
    }),
    pools: createPoolsService({
      repo: {} as PoolsRepository,
      existingOwnerIds: async () => [],
    }),
    mediaCleanup: {} as MediaCleanup,
    media: createMediaService({
      repo: { insert: unused, get: async () => null },
      mediaDir: 'data/media',
    }),
    posts: createPostsService({
      posts: {
        getMedia: unused,
        busyByPage: unused,
        createWithTargets: unused,
      },
      pages,
      rules: { getEffectiveRule: async () => null },
      pools: { peekMany: async () => ({}), consume: async () => {} },
      settings,
      enqueue: unused,
    }),
    targets: targetsService,
    alerts: {} as AlertsService,
    allowedHosts: ['127.0.0.1:3000'],
  })

  return { app, targetsRepo, enqueueBackfill, insertMany, replacePending }
}

describe('targets routes (Task 7)', () => {
  it('xóa theo lô kiểm tra ID, loại trùng và báo số bài bỏ qua', async () => {
    const { app, targetsRepo } = createTestHarness()
    const remove = (targetIds: string[]) =>
      app.request('/api/targets/remove', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ targetIds }),
      })
    for (const ids of [[], ['bad'], Array(501).fill(MEDIA_ID)]) {
      expect((await remove(ids)).status).toBe(400)
    }
    expect(targetsRepo.removeFromQueue).not.toHaveBeenCalled()
    const other = 'a991eb84-1d5a-4063-a4d3-f3a8eef08003'
    const response = await remove([MEDIA_ID, MEDIA_ID, other])
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ removed: 1, skipped: 1 })
    expect(targetsRepo.removeFromQueue).toHaveBeenCalledWith([MEDIA_ID, other])
  })

  it('GET /api/targets kiểm tra UUID và chuyển đúng bộ lọc từ Kho nội dung', async () => {
    const { app, targetsRepo } = createTestHarness()
    const list = vi.spyOn(targetsRepo, 'list')
    const targetId = 'a991eb84-1d5a-4063-a4d3-f3a8eef08003'
    const bad = await app.request('/api/targets?targetId=abc', {
      headers: jsonHeaders,
    })
    expect(bad.status).toBe(400)
    expect(list).not.toHaveBeenCalled()
    const ok = await app.request(`/api/targets?targetId=${targetId}`, {
      headers: jsonHeaders,
    })
    expect(ok.status).toBe(200)
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ targetId }))
  })

  it('POST /api/targets/backfill-comment kiểm tra backfillCommentsBody và trả { queued, skipped, skippedReasons, targetIds }', async () => {
    const { app, enqueueBackfill, insertMany } = createTestHarness()

    const bad = await app.request('/api/targets/backfill-comment', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ targetIds: [] }),
    })
    expect(bad.status).toBe(400)

    const badManual = await app.request('/api/targets/backfill-comment', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        targetIds: ['t1'],
        mode: 'manual',
        comments: [{ text: '  ', mediaId: null }],
      }),
    })
    expect(badManual.status).toBe(400)

    const ok = await app.request('/api/targets/backfill-comment', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        targetIds: ['t1', 't2'],
        mode: 'manual',
        comments: [{ text: 'Rải bù {caption}', mediaId: MEDIA_ID }],
      }),
    })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({
      queued: 1,
      skipped: 1,
      skippedReasons: { t2: 'not_published' },
      targetIds: ['t1'],
    })
    expect(insertMany).toHaveBeenCalledTimes(1)
    expect(enqueueBackfill).toHaveBeenCalledWith('t1', NOW)
  })

  it('GET /api/targets trả comments trên từng TargetDto', async () => {
    const { app } = createTestHarness()
    const res = await app.request('/api/targets', { headers })
    expect(res.status).toBe(200)
    const list = (await res.json()) as TargetDto[]
    const t2 = list.find((t) => t.id === 't2')
    expect(t2?.comments).toHaveLength(1)
    expect(t2?.comments?.[0]).toMatchObject({
      mediaId: MEDIA_ID,
      mediaUrl: `/api/media/${MEDIA_ID}/file`,
    })
  })

  it('PATCH /api/targets/:id cập nhật comments nhiều tầng và GET /api/targets/:id/variant trả renderedComments', async () => {
    const { app, replacePending } = createTestHarness()

    const patchRes = await app.request('/api/targets/t2', {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify({
        comments: [{ text: 'Mới', mediaId: MEDIA_ID }],
      }),
    })
    expect(patchRes.status).toBe(200)
    expect(replacePending).toHaveBeenCalledWith('t2', [
      { text: 'Mới', mediaId: MEDIA_ID },
    ])
    const updated = (await patchRes.json()) as TargetDto
    expect(updated.renderedComment).toBe('Mới')
    expect(updated.comments?.[0]).toMatchObject({
      text: 'Mới',
      mediaId: MEDIA_ID,
    })

    const variantRes = await app.request('/api/targets/t2/variant', { headers })
    expect(variantRes.status).toBe(200)
    expect(await variantRes.json()).toEqual({
      renderedContent: 'Post B',
      renderedComment: 'Cmt Post B',
      renderedComments: [
        {
          text: 'Cmt Post B',
          mediaId: MEDIA_ID,
          mediaUrl: `/api/media/${MEDIA_ID}/file`,
        },
      ],
    })
  })
})
