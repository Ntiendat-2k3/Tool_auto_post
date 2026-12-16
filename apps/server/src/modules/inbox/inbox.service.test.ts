import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  CreatePost,
  LinkFormatRule,
  PageDto,
  PoolDto,
  PoolKind,
  ScheduleRule,
} from '@tap/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  EffectiveCommentConfig,
  EffectiveContentConfig,
  PoolItemRow,
  PoolsRepository,
} from '../pools/pools.repository'
import { createPoolsService } from '../pools/pools.service'
import type { InboxRecent, InboxRecentStore } from './inbox.repository'
import { createInboxService } from './inbox.service'

const NOW = new Date('2026-12-08T10:00:00Z')
const RULE: ScheduleRule = {
  type: 'interval',
  intervalMinutes: 60,
  firstPostImmediately: true,
  quietHours: false,
}

let tmp: string
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'inbox-test-'))
})
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

function setup(
  opts: {
    rule?: ScheduleRule | null
    pool?: string | null
    store?: InboxRecentStore
    contentConfig?: EffectiveContentConfig
    pickSequential?: (poolId: string, seq: number) => Promise<string | null>
    pickFromPool?: (poolId: string) => Promise<string | null>
    pick?: (pageId: string, kind: PoolKind) => Promise<string | null>
    getEffectivePool?: (
      pageId: string,
      kind: PoolKind,
    ) => Promise<PoolDto | null>
    linkRules?: LinkFormatRule[]
  } = {},
) {
  const entries: InboxRecent[] = []
  const store: InboxRecentStore = opts.store ?? {
    add: async (e) => {
      entries.unshift(e)
    },
    list: async () => entries,
  }
  const page: PageDto = {
    id: '123',
    name: 'Trang A',
    pictureUrl: null,
    status: 'active',
    publishMode: 'tool',
    groupId: null,
    rule: null,
  }
  const inbox = join(tmp, 'inbox')
  const rows: { id: string; sha256?: string }[] = []
  const create = vi.fn(
    async (_input: CreatePost, _opts?: { draft?: boolean }) => ({
      postId: 'post1',
      targetIds: ['t1'],
    }),
  )
  const pickFn = vi.fn(opts.pick ?? (async () => opts.pool ?? null))
  const pickSequentialFn = vi.fn(opts.pickSequential ?? (async () => null))
  const pickFromPoolFn = vi.fn(opts.pickFromPool ?? (async () => null))
  const svc = createInboxService({
    settings: {
      get: async () => ({
        inboxDir: inbox,
        inboxCaptionSource: 'pool_then_filename' as const,
      }),
    },
    pages: { list: async () => [page] },
    groups: { list: async () => [] },
    rules: { getEffectiveRule: async () => opts.rule ?? null },
    pools: {
      pick: pickFn,
      ...(opts.contentConfig
        ? {
            getEffectiveContentConfig: async () =>
              opts.contentConfig as EffectiveContentConfig,
          }
        : {}),
      ...(opts.pickSequential ? { pickSequential: pickSequentialFn } : {}),
      ...(opts.pickFromPool ? { pickFromPool: pickFromPoolFn } : {}),
      ...(opts.getEffectivePool
        ? { getEffectivePool: opts.getEffectivePool }
        : {}),
    },
    ...(opts.linkRules
      ? { linkFormat: { getRules: async () => opts.linkRules ?? [] } }
      : {}),
    media: {
      insert: async (r) => {
        const row = { ...r, id: `m${rows.length + 1}` }
        rows.push(row)
        return row
      },
      findBySha256: async (h) => rows.find((r) => r.sha256 === h)?.id ?? null,
      remove: async () => {},
    },
    posts: { create, busyByPage: async () => ({}) },
    mediaDir: join(tmp, 'media'),
    recent: store,
    now: () => NOW,
    rng: () => 0,
  })
  const drop = async (name: string, content: string) => {
    const dir = join(inbox, 'Trang A_123')
    await mkdir(dir, { recursive: true })
    const p = join(dir, name)
    await writeFile(p, content)
    return p
  }
  return {
    svc,
    rows,
    create,
    drop,
    inbox,
    store,
    pickFn,
    pickSequentialFn,
    pickFromPoolFn,
  }
}

describe('inboxService.ingest', () => {
  it('cùng nội dung khác tên: lần hai bị bỏ qua, chỉ có 1 media', async () => {
    const { svc, rows, create, drop, inbox } = setup({ rule: RULE })
    await svc.ingest(await drop('a.jpg', 'noi dung'))
    await svc.ingest(await drop('b.jpg', 'noi dung'))
    expect(rows).toHaveLength(1)
    expect(create).toHaveBeenCalledTimes(1)
    expect(await readdir(join(inbox, 'Trang A_123'))).toEqual([])
  })

  it('trang không có quy tắc: target draft, không enqueue', async () => {
    const { svc, create, drop } = setup({ rule: null })
    await svc.ingest(await drop('a.jpg', 'x'))
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0]?.[1]).toEqual({ draft: true })
  })

  it('kho rỗng và pool_then_filename: caption lấy từ tên file', async () => {
    const { svc, create, drop } = setup({ rule: RULE, pool: null })
    await svc.ingest(await drop('canh_chua_ngay_mua.mp4', 'khong phai mp4'))
    const input = create.mock.calls[0]?.[0]
    expect(input?.content).toBe('canh chua ngay mua')
    expect(input?.targets[0]?.renderedContent).toBe('canh chua ngay mua')
  })

  it('create lỗi: file sang _loi, không trả về thư mục trang, có ghi kết quả', async () => {
    const { svc, create, drop, inbox } = setup({ rule: RULE })
    create.mockRejectedValueOnce(new Error('db down'))
    await svc.ingest(await drop('a.jpg', 'x'))
    expect(await readdir(join(inbox, 'Trang A_123'))).toEqual([])
    expect(await readdir(join(inbox, '_loi'))).toHaveLength(1)
    expect((await svc.overview()).recent[0]?.result).toContain('db down')
  })

  it('kết quả ghi bởi một service đọc được từ service khác dùng chung kho', async () => {
    const a = setup({ rule: RULE })
    const b = setup({ store: a.store })
    await a.svc.ingest(await a.drop('a.jpg', 'x'))
    const seen = (await b.svc.overview()).recent
    expect(seen).toHaveLength(1)
    expect(seen[0]?.file).toContain('a.jpg')
  })
})

const makePool = (
  id: string,
  kind: PoolKind,
  opts: Partial<PoolDto> = {},
): PoolDto => ({
  id,
  kind,
  name: `Pool ${id}`,
  strategy: 'random',
  linkedLinkPoolId: null,
  itemCount: 1,
  ...opts,
})

describe('inboxService content modes, sequential STT, link restore & comment placeholders', () => {
  it('mode = sequential: khớp 07_clip.mp4 lấy seq=7; thiếu số đầu hoặc thiếu seq thì sang _bo_qua, không fallback, không tiêu thụ linkPool', async () => {
    const capPool = makePool('cap-seq', 'caption', {
      strategy: 'sequential',
      linkedLinkPoolId: 'lp-1',
    })
    const linkPool = makePool('lp-1', 'link')
    const pickSequential = vi.fn(async (_id: string, seq: number) =>
      seq === 7 ? 'Câu số bảy #phim' : null,
    )
    const pickFromPool = vi.fn(async () => 'https://s.vn/7')

    const { svc, rows, create, drop, inbox } = setup({
      rule: RULE,
      contentConfig: { mode: 'sequential', pool: capPool, linkPool },
      pickSequential,
      pickFromPool,
    })

    await svc.ingest(await drop('07_clip.mp4', 'video-7'))
    expect(pickSequential).toHaveBeenCalledWith('cap-seq', 7)
    expect(pickFromPool).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0]?.[0]?.content).toBe(
      'Câu số bảy\nhttps://s.vn/7\n#phim',
    )

    // Thiếu số đầu tên tệp -> _bo_qua, không tạo media/post, không pickFromPool
    await svc.ingest(await drop('clip.mp4', 'video-no-seq'))
    // Không tìm thấy seq=99 trong kho -> _bo_qua, không fallback, không pickFromPool
    await svc.ingest(await drop('99_clip.mp4', 'video-99'))

    expect(create).toHaveBeenCalledTimes(1)
    expect(rows).toHaveLength(1)
    expect(pickFromPool).toHaveBeenCalledTimes(1)
    expect(await readdir(join(inbox, 'Trang A_123'))).toEqual([])
    expect(await readdir(join(inbox, '_bo_qua'))).toHaveLength(2)
    const recent = (await svc.overview()).recent
    expect(recent[0]?.result).toContain('bỏ qua')
    expect(recent[1]?.result).toContain('bỏ qua')
  })

  it('mode = filename_link & filename_link_inline: chèn link trước #hashtag; Link Pool rỗng vẫn đăng không link kèm ghi chú', async () => {
    const linkPool = makePool('lp-1', 'link')

    const inlineCase = setup({
      rule: RULE,
      contentConfig: {
        mode: 'filename_link_inline',
        pool: null,
        linkPool,
      },
      pickFromPool: async () => 'https://s.vn/inline',
    })
    await inlineCase.svc.ingest(
      await inlineCase.drop('Phim_hay_#phim_#hot.mp4', 'v1'),
    )
    expect(inlineCase.create.mock.calls[0]?.[0]?.content).toBe(
      'Phim hay https://s.vn/inline\n#phim #hot',
    )

    const blockCase = setup({
      rule: RULE,
      contentConfig: {
        mode: 'filename_link',
        pool: null,
        linkPool,
      },
      pickFromPool: async () => 'https://s.vn/newline',
    })
    await blockCase.svc.ingest(await blockCase.drop('Phim_hay_#phim.mp4', 'v2'))
    expect(blockCase.create.mock.calls[0]?.[0]?.content).toBe(
      'Phim hay\nhttps://s.vn/newline\n#phim',
    )

    const emptyLinkCase = setup({
      rule: RULE,
      contentConfig: {
        mode: 'filename_link',
        pool: null,
        linkPool,
      },
      pickFromPool: async () => null,
    })
    await emptyLinkCase.svc.ingest(
      await emptyLinkCase.drop('Phim_khong_link.mp4', 'v3'),
    )
    expect(emptyLinkCase.create).toHaveBeenCalledTimes(1)
    expect(emptyLinkCase.create.mock.calls[0]?.[0]?.content).toBe(
      'Phim khong link',
    )
    expect((await emptyLinkCase.svc.overview()).recent[0]?.result).toContain(
      'kho link rỗng',
    )
  })

  it('mode = random + linkedLinkPoolId: nối link trước hashtag, fallback tên tệp khi kho rỗng; comment giải {caption} (không link/hashtag) và {link} ưu tiên CommentPool.linkedLinkPoolId', async () => {
    const capPool = makePool('cap-rnd', 'caption', {
      linkedLinkPoolId: 'lp-cap',
    })
    const capLinkPool = makePool('lp-cap', 'link')
    const commentPool = makePool('cmt-pool', 'comment', {
      linkedLinkPoolId: 'lp-cmt',
    })

    const pickFromPool = vi.fn(async (poolId: string) => {
      if (poolId === 'cap-rnd') return 'Nội dung gốc hay #phim #hot'
      if (poolId === 'lp-cap') return 'https://cap-link.vn/1'
      if (poolId === 'lp-cmt') return 'https://cmt-link.vn/9'
      return null
    })
    const pick = vi.fn(async (_pageId: string, kind: PoolKind) => {
      if (kind === 'comment') return 'Xem: {caption} tại {link}'
      if (kind === 'link') return 'https://page-link.vn/fallback'
      return null
    })

    const { svc, create, drop } = setup({
      rule: RULE,
      contentConfig: { mode: 'random', pool: capPool, linkPool: capLinkPool },
      pickFromPool,
      pick,
      getEffectivePool: async (_p, kind) =>
        kind === 'comment' ? commentPool : null,
    })
    const file = await drop('ten_tep_fallback.mp4', 'vid')

    await svc.ingest(file)
    const input = create.mock.calls[0]?.[0]
    expect(input?.content).toBe(
      'Nội dung gốc hay\nhttps://cap-link.vn/1\n#phim #hot',
    )
    expect(input?.targets[0]?.renderedComment).toBe(
      'Xem: Nội dung gốc hay tại https://cmt-link.vn/9',
    )
    expect(pick).not.toHaveBeenCalledWith('123', 'link')

    // Khi Comment Pool không có linkedLinkPoolId -> fallback kho link của Page/Nhóm;
    // Khi comment KHÔNG chứa {link} -> không pick link pool.
    const commentNoLink = setup({
      rule: RULE,
      contentConfig: { mode: 'random', pool: capPool, linkPool: null },
      pickFromPool: vi.fn(async (poolId: string) =>
        poolId === 'cap-rnd' ? null : null,
      ),
      pick: vi.fn(async (_p, kind) =>
        kind === 'comment' ? 'Hay lắm: {caption}' : 'https://should-not-pick',
      ),
      getEffectivePool: async () => makePool('cmt-2', 'comment'),
    })
    const file2 = await commentNoLink.drop('Ten_tep_#tag.mp4', 'vid2')
    await commentNoLink.svc.ingest(file2)
    expect(commentNoLink.create.mock.calls[0]?.[0]?.content).toBe(
      'Ten tep #tag',
    )
    expect(
      commentNoLink.create.mock.calls[0]?.[0]?.targets[0]?.renderedComment,
    ).toBe('Hay lắm: Ten tep')
    expect(commentNoLink.pickFn).not.toHaveBeenCalledWith('123', 'link')

    // Khi Comment Pool không có linkedLinkPoolId nhưng comment có {link} -> fallback kho link của Page/Nhóm
    const commentFallbackLink = setup({
      rule: RULE,
      contentConfig: { mode: 'filename', pool: null, linkPool: null },
      pick: vi.fn(async (_p, kind) =>
        kind === 'comment'
          ? 'Link đây {link}'
          : 'https://page-link.vn/fallback',
      ),
      getEffectivePool: async () => makePool('cmt-3', 'comment'),
    })
    const file3 = await commentFallbackLink.drop('Bai_moi.mp4', 'vid3')
    await commentFallbackLink.svc.ingest(file3)
    expect(
      commentFallbackLink.create.mock.calls[0]?.[0]?.targets[0]
        ?.renderedComment,
    ).toBe('Link đây https://page-link.vn/fallback')
    expect(commentFallbackLink.pickFn).toHaveBeenCalledWith('123', 'link')
  })

  it('phục hồi URL bị lược ký tự trong tên tệp bằng linkFormat rules', async () => {
    const { svc, create, drop } = setup({
      rule: RULE,
      contentConfig: { mode: 'filename', pool: null, linkPool: null },
      linkRules: [
        { domain: 'phim.sbs', prefix: 'article', includeSubdomains: true },
      ],
    })
    await svc.ingest(
      await drop('httpsphim.sbsarticleco-gai-nam-ay_#phim.mp4', 'vid'),
    )
    expect(create.mock.calls[0]?.[0]?.content).toBe(
      'https://phim.sbs/article/co-gai-nam-ay #phim',
    )
  })

  it('escaped \\{link\\} và \\[r] trong Comment Pool chỉ render 1 lần, không tiêu thụ Link Pool và không thay URL', async () => {
    const commentItems: PoolItemRow[] = [
      { id: 'cmt-1', text: 'Chi tiết \\{link\\} \\[r] [d]', usedRound: 0 },
    ]
    const linkItems: PoolItemRow[] = [
      { id: 'lnk-1', text: 'https://should-not-consume.vn', usedRound: 0 },
    ]
    const poolsSvc = createPoolsService({
      repo: {
        getEffectiveContentConfig: async () => ({
          mode: 'filename',
          pool: null,
          linkPool: null,
        }),
        getEffectivePool: async (_p: string, kind: PoolKind) =>
          kind === 'comment' ? makePool('cmt-pool', 'comment') : null,
        getEffectiveItems: async (_p: string, kind: PoolKind) =>
          kind === 'comment' ? commentItems : kind === 'link' ? linkItems : [],
        getPoolItems: async (poolId: string) =>
          poolId === 'cmt-pool' ? commentItems : linkItems,
        getItemBySeq: async () => null,
        markUsed: async (id: string, oldRound: number, newRound: number) => {
          const all = [...commentItems, ...linkItems]
          const it = all.find((x) => x.id === id)
          if (it && it.usedRound === oldRound) {
            it.usedRound = newRound
            return true
          }
          return false
        },
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => ['123'],
      rng: () => 0,
    })

    const created: CreatePost[] = []
    const inbox = join(tmp, 'inbox')
    const svc = createInboxService({
      settings: {
        get: async () => ({
          inboxDir: inbox,
          inboxCaptionSource: 'pool_then_filename',
        }),
      },
      pages: {
        list: async () => [
          {
            id: '123',
            name: 'Trang A',
            pictureUrl: null,
            status: 'active',
            publishMode: 'tool',
            groupId: null,
            rule: null,
          },
        ],
      },
      groups: { list: async () => [] },
      rules: { getEffectiveRule: async () => RULE },
      pools: poolsSvc,
      media: {
        insert: async (r) => ({ ...r, id: 'm1' }),
        findBySha256: async () => null,
        remove: async () => {},
      },
      posts: {
        create: async (input) => {
          created.push(input)
          return { postId: 'post1', targetIds: ['t1'] }
        },
        busyByPage: async () => ({}),
      },
      mediaDir: join(tmp, 'media'),
      recent: { add: async () => {}, list: async () => [] },
      now: () => NOW,
      rng: () => 0,
    })

    const dir = join(inbox, 'Trang A_123')
    await mkdir(dir, { recursive: true })
    const filePath = join(dir, 'Bai_test.mp4')
    await writeFile(filePath, 'vid-escaped-link')

    await svc.ingest(filePath)
    expect(created[0]?.targets[0]?.renderedComment).toBe(
      'Chi tiết {link} [r] 08/12/2026',
    )
    expect(commentItems[0]?.usedRound).toBe(1)
    expect(linkItems[0]?.usedRound).toBe(0)
  })
})

const INBOX_CMT_MEDIA_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const INBOX_CMT_MEDIA_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

function setupWithPoolsService(opts: {
  contentConfig?: EffectiveContentConfig
  commentConfig: EffectiveCommentConfig
  captionItems?: PoolItemRow[]
  linkItems?: PoolItemRow[]
  commentItems?: PoolItemRow[]
  imageItems?: PoolItemRow[]
}) {
  const captionItems = (opts.captionItems ?? []).map((x) => ({ ...x }))
  const linkItems = (opts.linkItems ?? []).map((x) => ({ ...x }))
  const commentItems = (opts.commentItems ?? []).map((x) => ({ ...x }))
  const imageItems = (opts.imageItems ?? []).map((x) => ({ ...x }))
  const allItems = [
    ...captionItems,
    ...linkItems,
    ...commentItems,
    ...imageItems,
  ]

  const poolsById = (id: string): PoolItemRow[] => {
    if (id === opts.contentConfig?.pool?.id) return captionItems
    if (id === opts.contentConfig?.linkPool?.id) return linkItems
    if (id === opts.commentConfig.pool?.id) return commentItems
    if (id === opts.commentConfig.imagePool?.id) return imageItems
    if (id === opts.commentConfig.linkedLinkPool?.id) return linkItems
    return []
  }

  const poolsSvc = createPoolsService({
    repo: {
      getEffectiveContentConfig: async () =>
        opts.contentConfig ?? { mode: null, pool: null, linkPool: null },
      getEffectiveCommentConfig: async () => opts.commentConfig,
      getEffectivePool: async (_p: string, kind: PoolKind) => {
        if (kind === 'link' && linkItems.length > 0) {
          return makePool('page-link', 'link')
        }
        return null
      },
      getEffectiveItems: async (_p: string, kind: PoolKind) =>
        kind === 'link' ? linkItems : kind === 'comment' ? commentItems : [],
      getPoolItems: async (poolId: string) =>
        poolId === 'page-link' ? linkItems : poolsById(poolId),
      getItemBySeq: async (poolId: string, seq: number) =>
        poolsById(poolId).find((x) => x.seq === seq) ?? null,
      markUsed: async (id: string, oldRound: number, newRound: number) => {
        const it = allItems.find((x) => x.id === id)
        if (it && it.usedRound === oldRound) {
          it.usedRound = newRound
          return true
        }
        return false
      },
    } as unknown as PoolsRepository,
    existingOwnerIds: async () => ['123'],
    rng: () => 0,
  })

  const entries: InboxRecent[] = []
  const mediaRows: { id: string; sha256?: string }[] = []
  const created: Array<{
    input: CreatePost & { sourceFilename?: string | null }
    opts?: { draft?: boolean }
  }> = []
  const inbox = join(tmp, 'inbox')

  const svc = createInboxService({
    settings: {
      get: async () => ({
        inboxDir: inbox,
        inboxCaptionSource: 'pool_then_filename',
      }),
    },
    pages: {
      list: async () => [
        {
          id: '123',
          name: 'Trang A',
          pictureUrl: null,
          status: 'active',
          publishMode: 'tool',
          groupId: null,
          rule: null,
        },
      ],
    },
    groups: { list: async () => [] },
    rules: { getEffectiveRule: async () => RULE },
    pools: poolsSvc,
    media: {
      insert: async (r) => {
        const row = { ...r, id: `m${mediaRows.length + 1}` }
        mediaRows.push(row)
        return row
      },
      findBySha256: async (h) =>
        mediaRows.find((r) => r.sha256 === h)?.id ?? null,
      remove: async () => {},
    },
    posts: {
      create: async (input, createOpts) => {
        created.push({ input, opts: createOpts })
        return { postId: 'post1', targetIds: ['t1'] }
      },
      busyByPage: async () => ({}),
    },
    mediaDir: join(tmp, 'media'),
    recent: {
      add: async (e) => {
        entries.unshift(e)
      },
      list: async () => entries,
    },
    now: () => NOW,
    rng: () => 0,
  })

  const drop = async (name: string, content: string) => {
    const dir = join(inbox, 'Trang A_123')
    await mkdir(dir, { recursive: true })
    const p = join(dir, name)
    await writeFile(p, content)
    return p
  }

  return {
    svc,
    inbox,
    drop,
    created,
    mediaRows,
    entries,
    captionItems,
    linkItems,
    commentItems,
    imageItems,
  }
}

describe('inboxService comment nâng cao (sequential/stt pre-check, folder_named, folder_silent)', () => {
  it('imageMode = stt: thiếu STT hoặc thiếu câu comment seq -> _bo_qua trước khi moveFile/media.insert/tiêu thụ caption & link; thiếu ảnh vẫn đăng kèm cảnh báo', async () => {
    const capPool = makePool('cap-rnd', 'caption')
    const linkPool = makePool('lnk-1', 'link')
    const cmtPool = makePool('cmt-seq', 'comment', { strategy: 'sequential' })
    const imgPool = makePool('img-seq', 'comment_image', {
      strategy: 'sequential',
    })

    const h = setupWithPoolsService({
      contentConfig: { mode: 'random', pool: capPool, linkPool },
      commentConfig: {
        mode: 'sequential',
        pool: cmtPool,
        commentCount: null,
        imageMode: 'stt',
        imagePool: imgPool,
        imageCount: null,
        linkedLinkPool: null,
      },
      captionItems: [
        { id: 'cap-1', text: 'Caption random #tag', usedRound: 0 },
      ],
      linkItems: [{ id: 'lnk-1', text: 'https://s.vn/1', usedRound: 0 }],
      commentItems: [
        { id: 'cmt-5', text: 'Câu số 5: {caption}', seq: 5, usedRound: 0 },
      ],
      imageItems: [], // cố tình thiếu ảnh STT 5
    })

    // 1. Thiếu STT đầu tên tệp -> _bo_qua, không tạo media, không tiêu thụ caption/link
    await h.svc.ingest(await h.drop('khong_co_stt.mp4', 'v1'))
    // 2. Có STT 9 nhưng kho comment không có STT 9 -> _bo_qua, không tạo media, không tiêu thụ caption/link
    await h.svc.ingest(await h.drop('09_khong_co_cau.mp4', 'v2'))

    expect(h.mediaRows).toHaveLength(0)
    expect(h.created).toHaveLength(0)
    expect(h.captionItems[0]?.usedRound).toBe(0)
    expect(h.linkItems[0]?.usedRound).toBe(0)
    expect(await readdir(join(h.inbox, '_bo_qua'))).toHaveLength(2)
    expect(h.entries[0]?.result).toContain('bỏ qua')
    expect(h.entries[1]?.result).toContain('bỏ qua')

    // 3. Đúng STT 5 (thiếu ảnh STT 5) -> vẫn nhập bài, giữ comment chữ, ghi cảnh báo & truyền sourceFilename
    await h.svc.ingest(await h.drop('05_phim_hay.mp4', 'v3'))
    expect(h.mediaRows).toHaveLength(1)
    expect(h.created).toHaveLength(1)
    expect(h.created[0]?.input.sourceFilename).toBe('05_phim_hay.mp4')
    expect(h.created[0]?.input.targets[0]?.renderedComments).toEqual([
      { text: 'Câu số 5: Caption random', mediaId: null, mediaUrl: null },
    ])
    expect(h.entries[0]?.result).toContain('Thiếu ảnh comment STT 5')
    expect(h.commentItems[0]?.usedRound).toBe(1)
  })

  it('folder_named & folder_silent: bốc ảnh từ kho comment_image, truyền renderedComments & sourceFilename vào posts.create', async () => {
    const imgPool = makePool('img-pool', 'comment_image')

    const named = setupWithPoolsService({
      contentConfig: { mode: 'filename', pool: null, linkPool: null },
      commentConfig: {
        mode: null,
        pool: null,
        commentCount: null,
        imageMode: 'folder_named',
        imagePool: imgPool,
        imageCount: 2,
        linkedLinkPool: null,
      },
      imageItems: [
        {
          id: 'img-1',
          text: '01_Ao_Thun.jpg',
          usedRound: 0,
          mediaId: INBOX_CMT_MEDIA_1,
        },
        {
          id: 'img-2',
          text: '02_Quan-Jean.png',
          usedRound: 0,
          mediaId: INBOX_CMT_MEDIA_2,
        },
      ],
    })

    await named.svc.ingest(await named.drop('San_pham_moi.mp4', 'v-named'))
    expect(named.created[0]?.input.sourceFilename).toBe('San_pham_moi.mp4')
    expect(named.created[0]?.input.targets[0]?.renderedComment).toBe(
      '01 Ao Thun',
    )
    expect(named.created[0]?.input.targets[0]?.renderedComments).toEqual([
      {
        text: '01 Ao Thun',
        mediaId: INBOX_CMT_MEDIA_1,
        mediaUrl: `/api/media/${INBOX_CMT_MEDIA_1}/file`,
      },
      {
        text: '02 Quan Jean',
        mediaId: INBOX_CMT_MEDIA_2,
        mediaUrl: `/api/media/${INBOX_CMT_MEDIA_2}/file`,
      },
    ])
    expect(named.imageItems.every((i) => i.usedRound === 1)).toBe(true)

    const silent = setupWithPoolsService({
      contentConfig: { mode: 'filename', pool: null, linkPool: null },
      commentConfig: {
        mode: null,
        pool: null,
        commentCount: null,
        imageMode: 'folder_silent',
        imagePool: imgPool,
        imageCount: 1,
        linkedLinkPool: null,
      },
      imageItems: [
        {
          id: 'img-1',
          text: '01_Ao_Thun.jpg',
          usedRound: 0,
          mediaId: INBOX_CMT_MEDIA_1,
        },
      ],
    })

    await silent.svc.ingest(await silent.drop('Video_silent.mp4', 'v-silent'))
    expect(silent.created[0]?.input.sourceFilename).toBe('Video_silent.mp4')
    expect(silent.created[0]?.input.targets[0]?.renderedComment).toBe('')
    expect(silent.created[0]?.input.targets[0]?.renderedComments).toEqual([
      {
        text: '',
        mediaId: INBOX_CMT_MEDIA_1,
        mediaUrl: `/api/media/${INBOX_CMT_MEDIA_1}/file`,
      },
    ])
    expect(silent.imageItems[0]?.usedRound).toBe(1)
  })
})
