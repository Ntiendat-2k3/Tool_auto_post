import { healthResponseSchema } from '@tap/shared'
import { describe, expect, it } from 'vitest'
import { createApp } from './app'
import type { AlertsService } from './modules/alerts/alerts.service'
import { createGroupsService } from './modules/groups/groups.service'
import { createHealthService } from './modules/health/health.service'
import type { InboxService } from './modules/inbox/inbox.service'
import type { MediaCleanup } from './modules/media/cleanup'
import { createMediaService } from './modules/media/media.service'
import { createPagesService } from './modules/pages/pages.service'
import type { PoolsRepository } from './modules/pools/pools.repository'
import { createPoolsService } from './modules/pools/pools.service'
import { createPostsService } from './modules/posts/posts.service'
import { createTargetsService } from './modules/posts/targets.service'
import { createRulesService } from './modules/rules/rules.service'
import { createSettingsService } from './modules/settings/settings.service'

const settings = createSettingsService({
  repo: { getAll: async () => ({}), setMany: async () => {} },
  cipher: { encrypt: (s) => s, decrypt: (s) => s },
})
const unused = async () => {
  throw new Error('không dùng')
}
const pagesService = createPagesService({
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
const rulesRepoStub = {
  getEffectiveRule: async () => null,
  getEffectiveWithSource: async () => null,
  getOwnerRule: async () => null,
  listPageRules: async () => ({}),
  upsertMany: async () => {},
  deleteOwner: async () => {},
  setGlobal: async () => {},
  deleteGlobal: async () => {},
  getGlobal: async () => null,
}
const app = createApp({
  inbox: {} as InboxService,
  telegram: {
    settings,
    client: () => ({ getUpdates: async () => [], send: async () => {} }),
  },
  health: createHealthService({ pingDb: async () => {} }),
  settings,
  pages: pagesService,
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
    repo: rulesRepoStub,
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
    posts: { getMedia: unused, busyByPage: unused, createWithTargets: unused },
    pages: pagesService,
    rules: { getEffectiveRule: async () => null },
    pools: { peekMany: async () => ({}), consume: async () => {} },
    settings,
    enqueue: unused,
  }),
  targets: createTargetsService({
    targets: {
      list: async () => [],
      get: async () => null,
      updateIf: async () => false,
      upcoming: async () => [],
      recentPublished: async () => [],
      removeFromQueue: async () => [],
      failedCount: async () => 0,
    },
    posts: { get: async () => null },
    pages: pagesService,
    enqueue: unused,
    rules: { getEffectiveRule: async () => null },
    busyByPage: unused,
  }),
  alerts: {} as AlertsService,
  allowedHosts: ['127.0.0.1:3000'],
})

const headers = { host: '127.0.0.1:3000' }

describe('app', () => {
  it('GET /api/health trả 200 đúng schema', async () => {
    const res = await app.request('/api/health', { headers })
    expect(res.status).toBe(200)
    expect(healthResponseSchema.safeParse(await res.json()).success).toBe(true)
  })

  it('Host lạ bị chặn trước mọi route', async () => {
    const res = await app.request('/api/health', {
      headers: { host: 'evil.example' },
    })
    expect(res.status).toBe(403)
  })

  it('route lạ trả 404 dạng error', async () => {
    const res = await app.request('/api/khong-co', { headers })
    expect(res.status).toBe(404)
    const body = (await res.json()) as { error: { code: string } }
    expect(body.error.code).toBe('not_found')
  })
})

describe('settings routes', () => {
  it('GET /api/settings trả mặc định', async () => {
    const res = await app.request('/api/settings', { headers })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ hasAppSecret: false })
  })

  it('PUT với JSON hỏng trả 400', async () => {
    const res = await app.request('/api/settings', {
      method: 'PUT',
      headers,
      body: '{oops',
    })
    expect(res.status).toBe(400)
  })

  it('PUT với max < min trả 400', async () => {
    const res = await app.request('/api/settings', {
      method: 'PUT',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({
        fbAppId: 'a',
        spacingMinMinutes: 9,
        spacingMaxMinutes: 1,
        missedGraceHours: 2,
      }),
    })
    expect(res.status).toBe(400)
  })
})

describe('pages routes', () => {
  it('GET /api/pages trả mảng rỗng', async () => {
    const res = await app.request('/api/pages', { headers })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([])
  })

  it('POST candidates với JSON hỏng trả 400', async () => {
    const res = await app.request('/api/pages/candidates', {
      method: 'POST',
      headers,
      body: '{oops',
    })
    expect(res.status).toBe(400)
  })

  it('PATCH trang không tồn tại trả 404', async () => {
    const res = await app.request('/api/pages/x', {
      method: 'PATCH',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'disabled' }),
    })
    expect(res.status).toBe(404)
  })
})
