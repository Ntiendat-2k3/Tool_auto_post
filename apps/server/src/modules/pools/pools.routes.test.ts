import type { LinkFormatRule, PoolDto, PoolItemDto } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../../app'
import type { AlertsService } from '../alerts/alerts.service'
import { createGroupsService } from '../groups/groups.service'
import { createHealthService } from '../health/health.service'
import type { InboxService } from '../inbox/inbox.service'
import type { MediaCleanup } from '../media/cleanup'
import { createMediaService } from '../media/media.service'
import { createPagesService } from '../pages/pages.service'
import { createPostsService } from '../posts/posts.service'
import { createTargetsService } from '../posts/targets.service'
import { createRulesService } from '../rules/rules.service'
import { createSettingsService } from '../settings/settings.service'
import { createLinkFormatService } from './link-format.service'
import type { PoolsRepository } from './pools.repository'
import { createPoolsService } from './pools.service'

const POOL_ID_1 = '11111111-1111-4111-8111-111111111111'
const POOL_ID_2 = '22222222-2222-4222-8222-222222222222'
const LINK_POOL_ID = '33333333-3333-4333-8333-333333333333'
const COMMENT_POOL_ID = '55555555-5555-4555-8555-555555555555'
const COMMENT_SEQ_POOL_ID = '66666666-6666-4666-8666-666666666666'
const IMAGE_POOL_ID = '77777777-7777-4777-8777-777777777777'
const MEDIA_ID_1 = '88888888-8888-4888-8888-888888888881'
const MEDIA_ID_2 = '88888888-8888-4888-8888-888888888882'

const headers = { host: '127.0.0.1:3000' }
const jsonHeaders = { ...headers, 'content-type': 'application/json' }

const unused = async () => {
  throw new Error('không dùng')
}

function createTestHarness() {
  const settingsStore = new Map<string, string>()
  const settingsRepo = {
    async getAll() {
      return Object.fromEntries(settingsStore)
    },
    async setMany(kv: Record<string, string>) {
      for (const [k, v] of Object.entries(kv)) settingsStore.set(k, v)
    },
  }
  const settings = createSettingsService({
    repo: settingsRepo,
    cipher: { encrypt: (s) => s, decrypt: (s) => s },
  })
  const linkFormat = createLinkFormatService({ repo: settingsRepo })

  const poolsData = new Map<string, PoolDto>([
    [
      POOL_ID_1,
      {
        id: POOL_ID_1,
        kind: 'caption',
        name: 'Kho Caption',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 2,
      },
    ],
    [
      POOL_ID_2,
      {
        id: POOL_ID_2,
        kind: 'caption',
        name: 'Kho STT',
        strategy: 'sequential',
        linkedLinkPoolId: LINK_POOL_ID,
        itemCount: 1,
      },
    ],
    [
      LINK_POOL_ID,
      {
        id: LINK_POOL_ID,
        kind: 'link',
        name: 'Kho Link',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 3,
      },
    ],
    [
      COMMENT_POOL_ID,
      {
        id: COMMENT_POOL_ID,
        kind: 'comment',
        name: 'Kho Comment Random',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 4,
      },
    ],
    [
      COMMENT_SEQ_POOL_ID,
      {
        id: COMMENT_SEQ_POOL_ID,
        kind: 'comment',
        name: 'Kho Comment STT',
        strategy: 'sequential',
        linkedLinkPoolId: null,
        itemCount: 2,
      },
    ],
    [
      IMAGE_POOL_ID,
      {
        id: IMAGE_POOL_ID,
        kind: 'comment_image',
        name: 'Kho Ảnh Comment',
        strategy: 'sequential',
        linkedLinkPoolId: null,
        itemCount: 2,
      },
    ],
  ])

  const repoSpies = {
    list: vi.fn(async () => [...poolsData.values()]),
    get: vi.fn(async (id: string) => poolsData.get(id) ?? null),
    create: vi.fn(
      async (kind: PoolDto['kind'], name: string, strategy = 'random') => {
        const id = '44444444-4444-4444-8444-444444444444'
        poolsData.set(id, {
          id,
          kind,
          name,
          strategy,
          linkedLinkPoolId: null,
          itemCount: 0,
        })
        return id
      },
    ),
    rename: vi.fn(async () => {}),
    update: vi.fn(async (id: string, patch: Partial<PoolDto>) => {
      const cur = poolsData.get(id)
      if (cur) poolsData.set(id, { ...cur, ...patch })
    }),
    remove: vi.fn(async () => [] as string[]),
    listItems: vi.fn(async (): Promise<PoolItemDto[]> => []),
    getPoolItems: vi.fn(async () => []),
    getItemBySeq: vi.fn(async () => null),
    addItems: vi.fn(async (_id: string, texts: string[]) => texts.length),
    replaceItems: vi.fn(async (_id: string, texts: string[]) => texts.length),
    insertImageItems: vi.fn(
      async (
        _id: string,
        items: Array<{ mediaId: string; text: string; seq: number | null }>,
      ) => items.length,
    ),
    checkMedia: vi.fn(async (ids: string[]) =>
      ids.map((id) => ({ id, kind: 'image' as const, deletedAt: null })),
    ),
    importSequential: vi.fn(
      async (_id: string, items: { seq: number; text: string }[]) => ({
        added: items.length,
        updated: 0,
        total: items.length,
      }),
    ),
    clearItems: vi.fn(async () => [] as string[]),
    removeItem: vi.fn(async () => [] as string[]),
    assign: vi.fn(async () => {}),
    assignBulk: vi.fn(async () => {}),
    listAssignments: vi.fn(async () => []),
    getEffectiveContentConfig: vi.fn(async () => ({
      mode: 'filename_link' as const,
      pool: null,
      linkPool: poolsData.get(LINK_POOL_ID) ?? null,
    })),
    getEffectivePool: vi.fn(async () => null),
    getEffectiveItems: vi.fn(async () => []),
    incrementUsed: vi.fn(async () => {}),
    markUsed: vi.fn(async () => true),
  } satisfies PoolsRepository

  const pools = createPoolsService({
    repo: repoSpies,
    existingOwnerIds: async (_type, ids) =>
      ids.filter((id) => id !== 'missing'),
    rng: () => 0,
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
    pools,
    linkFormat,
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
      pages,
      enqueue: unused,
      rules: { getEffectiveRule: async () => null },
      busyByPage: unused,
    }),
    alerts: {} as AlertsService,
    allowedHosts: ['127.0.0.1:3000'],
  })

  return { app, settingsStore, repoSpies, linkFormat }
}

describe('pools routes (Task 6)', () => {
  it('imports structured items with blank lines inside a caption', async () => {
    const { app, repoSpies } = createTestHarness()
    const items = [{ seq: 3, text: 'First paragraph\n\nSecond paragraph' }]
    const response = await app.request(`/api/pools/${POOL_ID_2}/items/import`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ items, mode: 'replace' }),
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ added: 1, updated: 0, total: 1 })
    expect(repoSpies.importSequential).toHaveBeenCalledWith(
      POOL_ID_2,
      items,
      'replace',
    )
  })
  it('khai báo link-format, assign-bulk, spintax-preview trước /:id không bị nuốt thành :id', async () => {
    const { app, repoSpies } = createTestHarness()

    const r1 = await app.request('/api/pools/link-format', { headers })
    expect(r1.status).toBe(200)
    expect(await r1.json()).toEqual({ list: [] })

    const r2 = await app.request('/api/pools/assign-bulk', {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        ownerType: 'page',
        ownerIds: ['p1', 'p2'],
        kind: 'caption',
        poolId: null,
        mode: 'filename',
      }),
    })
    expect(r2.status).toBe(204)
    expect(repoSpies.assignBulk).toHaveBeenCalledTimes(1)

    const r3 = await app.request('/api/pools/spintax-preview', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ text: '{A|B}' }),
    })
    expect(r3.status).toBe(200)

    expect(repoSpies.get).not.toHaveBeenCalledWith('link-format')
    expect(repoSpies.get).not.toHaveBeenCalledWith('assign-bulk')
    expect(repoSpies.get).not.toHaveBeenCalledWith('spintax-preview')
  })

  it('POST /api/pools & PATCH /api/pools/:id hỗ trợ strategy và linkedLinkPoolId', async () => {
    const { app } = createTestHarness()

    const createdRes = await app.request('/api/pools', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        kind: 'caption',
        name: 'Kho mới',
        strategy: 'sequential',
      }),
    })
    expect(createdRes.status).toBe(201)
    expect(await createdRes.json()).toMatchObject({
      kind: 'caption',
      name: 'Kho mới',
      strategy: 'sequential',
    })

    const patchRes = await app.request(`/api/pools/${POOL_ID_1}`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify({
        name: 'Kho đã sửa',
        strategy: 'sequential',
        linkedLinkPoolId: LINK_POOL_ID,
      }),
    })
    expect(patchRes.status).toBe(200)
    expect(await patchRes.json()).toMatchObject({
      id: POOL_ID_1,
      name: 'Kho đã sửa',
      strategy: 'sequential',
      linkedLinkPoolId: LINK_POOL_ID,
    })

    const emptyPatch = await app.request(`/api/pools/${POOL_ID_1}`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify({}),
    })
    expect(emptyPatch.status).toBe(400)
  })

  it('POST /items/replace và DELETE /items hoạt động với rawText hoặc texts', async () => {
    const { app, repoSpies } = createTestHarness()

    const rep1 = await app.request(`/api/pools/${POOL_ID_1}/items/replace`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ rawText: 'Mục 1\nDòng 2\n\nMục 2' }),
    })
    expect(rep1.status).toBe(200)
    expect(await rep1.json()).toEqual({ added: 2, total: 2 })
    expect(repoSpies.replaceItems).toHaveBeenLastCalledWith(POOL_ID_1, [
      'Mục 1\nDòng 2',
      'Mục 2',
    ])

    const rep2 = await app.request(`/api/pools/${POOL_ID_1}/items/replace`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ texts: ['  X  ', '', 'Y'] }),
    })
    expect(rep2.status).toBe(200)
    expect(await rep2.json()).toEqual({ added: 2, total: 2 })

    const clr = await app.request(`/api/pools/${POOL_ID_1}/items`, {
      method: 'DELETE',
      headers,
    })
    expect(clr.status).toBe(204)
    expect(repoSpies.clearItems).toHaveBeenCalledWith(POOL_ID_1)
    expect(repoSpies.removeItem).not.toHaveBeenCalled()
  })

  it('POST /api/pools/:id/items/import trả 400 khi CSV/TXT thiếu STT hợp lệ, trả 200 khi hợp lệ', async () => {
    const { app, repoSpies } = createTestHarness()

    const badTxt = await app.request(`/api/pools/${POOL_ID_2}/items/import`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        rawText: '1. Hợp lệ\n\nDòng thiếu số',
        format: 'txt',
        mode: 'replace',
      }),
    })
    expect(badTxt.status).toBe(400)

    const badCsv = await app.request(`/api/pools/${POOL_ID_2}/items/import`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        rawText: 'abc,Nội dung thiếu STT',
        format: 'csv',
        mode: 'append',
      }),
    })
    expect(badCsv.status).toBe(400)

    const okCsv = await app.request(`/api/pools/${POOL_ID_2}/items/import`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        rawText: 'STT,NoiDung\n1,Caption một\n2,"Caption hai"',
        format: 'csv',
        mode: 'append',
      }),
    })
    expect(okCsv.status).toBe(200)
    expect(await okCsv.json()).toEqual({ added: 2, updated: 0, total: 2 })
    expect(repoSpies.importSequential).toHaveBeenCalledWith(
      POOL_ID_2,
      [
        { seq: 1, text: 'Caption một' },
        { seq: 2, text: 'Caption hai' },
      ],
      'append',
    )
  })

  it('PUT /api/pools/assign & PUT /api/pools/assign-bulk hỗ trợ mode và linkPoolId', async () => {
    const { app, repoSpies } = createTestHarness()

    const assignRes = await app.request('/api/pools/assign', {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'caption',
        poolId: null,
        mode: 'filename_link_inline',
        linkPoolId: LINK_POOL_ID,
      }),
    })
    expect(assignRes.status).toBe(204)
    expect(repoSpies.assign).toHaveBeenCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'caption',
      poolId: null,
      mode: 'filename_link_inline',
      linkPoolId: LINK_POOL_ID,
    })

    const bulkRes = await app.request('/api/pools/assign-bulk', {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        ownerType: 'group',
        ownerIds: ['g1', 'g2'],
        kind: 'caption',
        poolId: POOL_ID_1,
        mode: 'random',
      }),
    })
    expect(bulkRes.status).toBe(204)
    expect(repoSpies.assignBulk).toHaveBeenCalledWith({
      ownerType: 'group',
      ownerIds: ['g1', 'g2'],
      kind: 'caption',
      poolId: POOL_ID_1,
      mode: 'random',
      linkPoolId: null,
    })
  })

  it('PUT /api/pools/link-format lưu chuẩn hoá và POST /api/pools/link-format/test trả suggested và restored', async () => {
    const { app, settingsStore } = createTestHarness()

    const saveRes = await app.request('/api/pools/link-format', {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        list: [
          {
            domain: 'HTTPS://Phim.SBS/',
            prefix: ' article ',
            includeSubdomains: true,
          },
          {
            domain: 'https://',
            prefix: 'ignored',
            includeSubdomains: false,
          },
        ] satisfies LinkFormatRule[],
      }),
    })
    expect(saveRes.status).toBe(200)
    const savedBody = (await saveRes.json()) as { list: LinkFormatRule[] }
    expect(savedBody.list).toEqual([
      { domain: 'phim.sbs', prefix: 'article', includeSubdomains: true },
    ])
    expect(JSON.parse(settingsStore.get('linkFormatRules') ?? '[]')).toEqual(
      savedBody.list,
    )

    const getRes = await app.request('/api/pools/link-format', { headers })
    expect(getRes.status).toBe(200)
    expect(await getRes.json()).toEqual(savedBody)

    const testUrl = await app.request('/api/pools/link-format/test', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        text: 'https://www.phim.sbs/article/co-gai-nam-ay',
      }),
    })
    expect(testUrl.status).toBe(200)
    expect(await testUrl.json()).toEqual({
      suggested: {
        domain: 'phim.sbs',
        prefix: 'article',
        includeSubdomains: true,
      },
      restored: 'https://www.phim.sbs/article/co-gai-nam-ay',
    })

    const testMangled = await app.request('/api/pools/link-format/test', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        text: 'Xem phim httpsphim.sbsarticleco-gai-nam-ay',
      }),
    })
    expect(testMangled.status).toBe(200)
    expect(await testMangled.json()).toEqual({
      suggested: null,
      restored: 'Xem phim https://phim.sbs/article/co-gai-nam-ay',
    })

    // Dữ liệu lỗi trong settings không làm sập GET /link-format
    settingsStore.set('linkFormatRules', '{broken-json')
    const badStoreGet = await app.request('/api/pools/link-format', { headers })
    expect(badStoreGet.status).toBe(200)
    expect(await badStoreGet.json()).toEqual({ list: [] })
  })

  it('POST /api/pools/spintax-preview trả đúng count biến thể (mặc định 5, max 20) và hỗ trợ caption/link', async () => {
    const { app } = createTestHarness()

    const defRes = await app.request('/api/pools/spintax-preview', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        text: '{Xin chào|Hi} {caption} - {link}',
        caption: 'Phim mới #hot',
        link: 'https://phim.sbs/a',
      }),
    })
    expect(defRes.status).toBe(200)
    const defBody = (await defRes.json()) as { variants: string[] }
    expect(defBody.variants).toHaveLength(5)
    for (const v of defBody.variants) {
      expect([
        'Xin chào Phim mới - https://phim.sbs/a',
        'Hi Phim mới - https://phim.sbs/a',
      ]).toContain(v)
    }

    const maxRes = await app.request('/api/pools/spintax-preview', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ text: 'Mẫu [n]', count: 20 }),
    })
    expect(maxRes.status).toBe(200)
    const maxBody = (await maxRes.json()) as { variants: string[] }
    expect(maxBody.variants).toHaveLength(20)

    const tooManyRes = await app.request('/api/pools/spintax-preview', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ text: 'Mẫu', count: 21 }),
    })
    expect(tooManyRes.status).toBe(400)

    const zeroRes = await app.request('/api/pools/spintax-preview', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({ text: 'Mẫu', count: 0 }),
    })
    expect(zeroRes.status).toBe(400)
  })

  it('GET /api/pages/:id/pool-summary trả về contentMode và linkedLinkPoolName', async () => {
    const { app } = createTestHarness()
    const res = await app.request('/api/pages/p1/pool-summary', { headers })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      caption: null,
      comment: null,
      link: null,
      contentMode: 'filename_link',
      linkedLinkPoolName: 'Kho Link',
      commentMode: null,
      commentCount: null,
      imageMode: null,
      imagePoolName: null,
      imageCount: null,
    })
  })

  it('POST /api/pools/:id/image-items validate addImagePoolItemsBody và gọi svc.addImageItems', async () => {
    const { app, repoSpies } = createTestHarness()

    const badEmpty = await app.request(
      `/api/pools/${IMAGE_POOL_ID}/image-items`,
      {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ items: [] }),
      },
    )
    expect(badEmpty.status).toBe(400)

    const badUuid = await app.request(
      `/api/pools/${IMAGE_POOL_ID}/image-items`,
      {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({
          items: [{ mediaId: 'not-a-uuid', filename: '01_a.jpg' }],
        }),
      },
    )
    expect(badUuid.status).toBe(400)

    const okRes = await app.request(`/api/pools/${IMAGE_POOL_ID}/image-items`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        items: [
          { mediaId: MEDIA_ID_1, filename: '01_anh1.jpg' },
          { mediaId: MEDIA_ID_2, filename: 'anh2.png', seq: 2 },
        ],
      }),
    })
    expect(okRes.status).toBe(201)
    expect(await okRes.json()).toEqual({ added: 2 })
    expect(repoSpies.insertImageItems).toHaveBeenCalledWith(IMAGE_POOL_ID, [
      { mediaId: MEDIA_ID_1, text: '01_anh1.jpg', seq: 1 },
      { mediaId: MEDIA_ID_2, text: 'anh2.png', seq: 2 },
    ])
  })

  it('GET /api/pools/:id/items trả về danh sách item (bao gồm mediaUrl từ repository)', async () => {
    const { app, repoSpies } = createTestHarness()
    repoSpies.listItems.mockResolvedValueOnce([
      {
        id: 'item-1',
        text: '01_anh.jpg',
        seq: 1,
        mediaId: MEDIA_ID_1,
        mediaUrl: `/api/media/${MEDIA_ID_1}/file`,
      },
      {
        id: 'item-2',
        text: 'text thuần',
        seq: null,
        mediaId: null,
        mediaUrl: null,
      },
    ])

    const res = await app.request(`/api/pools/${IMAGE_POOL_ID}/items`, {
      headers,
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      {
        id: 'item-1',
        text: '01_anh.jpg',
        seq: 1,
        mediaId: MEDIA_ID_1,
        mediaUrl: `/api/media/${MEDIA_ID_1}/file`,
      },
      {
        id: 'item-2',
        text: 'text thuần',
        seq: null,
        mediaId: null,
        mediaUrl: null,
      },
    ])
  })

  it('PUT /api/pools/assign & PUT /api/pools/assign-bulk truyền đầy đủ cấu hình Comment nhiều tầng & ảnh kèm', async () => {
    const { app, repoSpies } = createTestHarness()

    const r1 = await app.request('/api/pools/assign', {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: COMMENT_POOL_ID,
        mode: 'random',
        commentCount: 3,
      }),
    })
    expect(r1.status).toBe(204)
    expect(repoSpies.assign).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: COMMENT_POOL_ID,
      mode: 'random',
      linkPoolId: null,
      commentCount: 3,
      imageMode: null,
      imagePoolId: null,
      imageCount: null,
    })

    const r2 = await app.request('/api/pools/assign', {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: null,
        mode: null,
        imageMode: 'folder_named',
        imagePoolId: IMAGE_POOL_ID,
        imageCount: 2,
      }),
    })
    expect(r2.status).toBe(204)
    expect(repoSpies.assign).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: null,
      mode: null,
      linkPoolId: null,
      commentCount: null,
      imageMode: 'folder_named',
      imagePoolId: IMAGE_POOL_ID,
      imageCount: 2,
    })

    const r3 = await app.request('/api/pools/assign', {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: null,
        mode: 'none',
      }),
    })
    expect(r3.status).toBe(204)
    expect(repoSpies.assign).toHaveBeenLastCalledWith({
      ownerType: 'page',
      ownerId: 'p1',
      kind: 'comment',
      poolId: null,
      mode: 'none',
      linkPoolId: null,
      commentCount: null,
      imageMode: null,
      imagePoolId: null,
      imageCount: null,
    })

    const bulk = await app.request('/api/pools/assign-bulk', {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({
        ownerType: 'group',
        ownerIds: ['g1', 'g2'],
        kind: 'comment',
        poolId: COMMENT_SEQ_POOL_ID,
        mode: 'sequential',
        imageMode: 'stt',
        imagePoolId: IMAGE_POOL_ID,
      }),
    })
    expect(bulk.status).toBe(204)
    expect(repoSpies.assignBulk).toHaveBeenLastCalledWith({
      ownerType: 'group',
      ownerIds: ['g1', 'g2'],
      kind: 'comment',
      poolId: COMMENT_SEQ_POOL_ID,
      mode: 'sequential',
      linkPoolId: null,
      commentCount: null,
      imageMode: 'stt',
      imagePoolId: IMAGE_POOL_ID,
      imageCount: null,
    })
  })
})
