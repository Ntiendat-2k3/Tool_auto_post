import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  CreatePost,
  LinkFormatRule,
  PageDto,
  PoolDto,
  PoolKind,
  ScheduleRule,
  VideoCard,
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
import { createInboxService, MSG_LEGACY_GROUP_FOLDER } from './inbox.service'
import type { Claim, VideoImportStore } from './video-imports.repository'
import { captionFor } from './video-library'
import { sha256Of } from './video-transfer'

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

// MP4 tối giản có thông tin kích thước và thời lượng cho bộ đọc của inbox.
function videoBytes(content: string) {
  function box(type: string, payload: Buffer) {
    const header = Buffer.alloc(8)
    header.writeUInt32BE(8 + payload.length)
    header.write(type, 4)
    return Buffer.concat([header, payload])
  }
  const mvhd = Buffer.alloc(100)
  mvhd.writeUInt32BE(1000, 12)
  mvhd.writeUInt32BE(12000, 16)
  const tkhd = Buffer.alloc(84)
  tkhd.writeUInt32BE(1280 * 65536, 76)
  tkhd.writeUInt32BE(720 * 65536, 80)
  return Buffer.concat([
    box(
      'moov',
      Buffer.concat([box('mvhd', mvhd), box('trak', box('tkhd', tkhd))]),
    ),
    box('mdat', Buffer.from(content)),
  ])
}

function fakeImports(rows: { id: string; sha256?: string }[] = []) {
  const items: Claim[] = []
  function getItem(id: string) {
    const item = items.find((x) => x.id === id)
    if (!item) throw new Error(`Unknown import ${id}`)
    return item
  }
  const imports: VideoImportStore = {
    async lookup(id) {
      return items.find((x) => x.id === id) ?? null
    },
    async claim(input) {
      if (
        items.some(
          (x) => x.sourcePath === input.sourcePath && x.stage === 'moving',
        )
      )
        return null
      const item = {
        ...input,
        id: String(items.length + 1),
        lease: 'lease',
        stage: 'moving',
        originalFolder: input.folder,
        originalFilename: input.filename,
        caption: null,
        mediaId: null,
        postId: null,
      } as Claim
      items.push(item)
      return item
    },
    async renew() {
      return true
    },
    async resumeExpired() {
      return null
    },
    async attachMedia(id, _, row) {
      const mediaId = `m${rows.length + 1}`
      rows.push({ ...row, id: mediaId })
      Object.assign(getItem(id), {
        mediaId,
        stage: 'analyzing',
      })
      return mediaId
    },
    async update(id, _, patch) {
      Object.assign(getItem(id), patch)
    },
    async setCaption(id, caption, captionSource) {
      Object.assign(getItem(id), { caption, captionSource, reason: null })
      return true
    },
  }
  return { items, imports }
}
function setup(
  opts: {
    captionVideo?: (mediaId: string) => Promise<string>
    rule?: ScheduleRule | null
    pool?: string | null
    store?: InboxRecentStore
    contentConfig?: EffectiveContentConfig
    pickFromPool?: (poolId: string) => Promise<string | null>
    pick?: (pageId: string, kind: PoolKind) => Promise<string | null>
    getEffectivePool?: (
      pageId: string,
      kind: PoolKind,
    ) => Promise<PoolDto | null>
    linkRules?: LinkFormatRule[]
    history?: { pageId: string; at: Date }[]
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
  const pickFromPoolFn = vi.fn(opts.pickFromPool ?? (async () => null))
  const { items, imports } = fakeImports(rows)
  const svc = createInboxService({
    imports,
    captionVideo: opts.captionVideo ?? (async () => 'Caption video'),
    settings: {
      get: async () => ({ inboxDir: inbox }),
    },
    pages: { list: async () => [page] },
    pools: {
      pick: pickFn,
      ...(opts.contentConfig
        ? {
            getEffectiveContentConfig: async () =>
              opts.contentConfig as EffectiveContentConfig,
          }
        : {}),
      ...(opts.pickFromPool ? { pickFromPool: pickFromPoolFn } : {}),
      ...(opts.getEffectivePool
        ? { getEffectivePool: opts.getEffectivePool }
        : {}),
    },
    ...(opts.linkRules
      ? { linkFormat: { getRules: async () => opts.linkRules ?? [] } }
      : {}),
    posts: {
      create,
      busyByPage: async () => ({}),
      sameVideoHistory: async () => opts.history ?? [],
    },
    mediaDir: join(tmp, 'media'),
    recent: store,
    now: () => NOW,
    rng: () => 0,
  })
  const drop = async (
    name: string,
    content: string,
    folder = 'Trang A_123',
  ) => {
    const dir = join(inbox, folder)
    await mkdir(dir, { recursive: true })
    const p = join(dir, name)
    await writeFile(p, /\.(mp4|mov)$/i.test(p) ? videoBytes(content) : content)
    return p
  }
  return {
    svc,
    items,
    imports,
    page,
    rows,
    create,
    drop,
    inbox,
    store,
    pickFn,
    pickFromPoolFn,
  }
}

describe('inboxService.ingest', () => {
  it('chuyển trước khi gọi AI, không tạo txt và không bốc caption STT', async () => {
    let release!: (s: string) => void
    const wait = new Promise<string>((r) => {
      release = r
    })
    const captionVideo = vi.fn(async (_id: string) => wait)
    const { svc, create, drop, pickFn, items, inbox } = setup({
      captionVideo,
      rule: RULE,
      contentConfig: { mode: 'sequential', pool: null, linkPool: null },
    })
    const file = await drop('hồ.mp4', 'video')
    const result = svc.ingest(file)
    try {
      await vi.waitFor(() =>
        expect(captionVideo).toHaveBeenCalledWith('m1', [], '123'),
      )
      expect(items[0]?.stage).toBe('analyzing')
      expect(await readdir(join(inbox, 'Trang A_123'))).toEqual([])
      expect(await readFile(join(tmp, 'media', items[0]?.path ?? ''))).toEqual(
        videoBytes('video'),
      )
      expect(create).not.toHaveBeenCalled()
    } finally {
      release('Một chiều bên hồ')
      await result
    }
    expect(items[0]).toMatchObject({
      stage: 'linked',
      caption: 'Một chiều bên hồ',
      captionSource: 'gemini',
    })
    expect(create.mock.calls[0]?.[0].targets[0]?.renderedContent).toBe(
      'Một chiều bên hồ',
    )
    expect(pickFn).not.toHaveBeenCalledWith('123', 'caption')
    expect(await svc.pendingFiles()).toEqual([])
    expect(await readdir(join(inbox, 'Trang A_123'))).toEqual([])
    await svc.ingest(await drop('hồ.mp4', 'khác'))
    expect(items).toHaveLength(2)
    await svc.ingest(await drop('trùng.mp4', 'video'))
    await svc.ingest(await drop('trùng.mp4', 'video'))
    expect(create).toHaveBeenCalledTimes(4)
    expect(captionVideo).toHaveBeenCalledTimes(4)
    expect(new Set(items.map((item) => item.mediaId)).size).toBe(4)
    expect(await readdir(inbox)).not.toContain('_trung')
  })
  it('caption AI vào nháp chờ duyệt, không tự hẹn lịch dù trang có quy tắc', async () => {
    const captionVideo = vi.fn(async () => 'Caption video')
    const { svc, create, drop } = setup({ rule: RULE, captionVideo })
    const result = await svc.ingest(await drop('clip.mp4', 'data'))
    expect(create.mock.calls[0]?.[0].targets[0]).toMatchObject({
      renderedContent: 'Caption video',
    })
    expect(create.mock.calls[0]?.[1]).toEqual({ draft: true })
    expect(result).toContain('chờ duyệt')
    expect(captionVideo).toHaveBeenCalledWith(expect.any(String), [], '123')
  })
  it('AI lỗi chỉ lưu tên file vào nháp kể cả khi bật đăng ngay, không lộ lỗi', async () => {
    const { svc, create, drop, items } = setup({
      rule: RULE,
      captionVideo: async () => {
        throw Error('secret')
      },
      pool: 'khác',
    })
    const file = await drop('07_Đẹp__quá.v2.MOV', 'data')
    expect(await svc.ingest(file)).not.toContain('secret')
    expect(create.mock.calls[0]?.[0].content).toBe('07_Đẹp__quá.v2')
    expect(create.mock.calls[0]?.[1]).toEqual({ draft: true })
    expect(items[0]).toMatchObject({
      caption: '07_Đẹp__quá.v2',
      captionSource: 'filename',
    })
    expect(items[0]?.reason).not.toContain('secret')
    for (const response of ['   ', 'x'.repeat(2201)])
      expect(
        (await captionFor('m1', 'A_b.mp4', async () => response)).text,
      ).toBe('A_b')
  })
  it('gốc lưu kho, thả lại vào trang tạo video và caption riêng', async () => {
    const captionVideo = vi.fn(async () => 'Caption gốc')
    const { svc, create, inbox, items, rows, drop } = setup({ captionVideo })
    await svc.syncFolders()
    const file = join(inbox, 'gốc.mp4')
    await writeFile(file, videoBytes('data'))
    expect(await svc.pendingFiles()).toContain(file)
    await svc.ingest(file)
    expect(items[0]?.stage).toBe('stored')
    expect(create).not.toHaveBeenCalled()
    expect(await svc.pendingFiles()).toEqual([])
    expect(await readdir(inbox)).toEqual(['Trang A_123'])
    await svc.ingest(await drop('gốc.mp4', 'data'))
    expect(rows).toHaveLength(2)
    expect(items[0]?.stage).toBe('stored')
    expect(items[1]?.stage).toBe('linked')
    expect(create.mock.calls[0]?.[0].content).toBe('Caption gốc')
    expect(create.mock.calls[0]?.[1]).toEqual({ draft: true })
    expect(captionVideo).toHaveBeenCalledTimes(2)
    expect(await readdir(inbox)).not.toContain('_trung')
  })
  it('không nhập lại cặp file cũ', async () => {
    const { svc, create, drop } = setup()
    const file = await drop('old.mp4', 'old')
    await writeFile(`${file}.txt`, 'caption')
    await svc.ingest(file)
    expect(await svc.pendingFiles()).toEqual([])
    expect((await svc.overview()).legacyFiles).toContain(file)
    expect(await readFile(`${file}.txt`, 'utf8')).toBe('caption')
    expect(create).not.toHaveBeenCalled()
  })
  it('trang ngừng hoạt động trong lúc xử lý giữ caption, không tạo bài', async () => {
    const { svc, create, drop, items, page } = setup({
      captionVideo: async () => {
        page.status = 'disabled' as PageDto['status']
        return 'Giữ lại'
      },
    })
    await svc.ingest(await drop('a.mp4', 'abc'))
    expect(items[0]).toMatchObject({ stage: 'failed', caption: 'Giữ lại' })
    expect(create).not.toHaveBeenCalled()
  })
  it('khôi phục sau khi đã chuyển video nhưng chưa gắn media', async () => {
    const { svc, imports, items, inbox, drop, create } = setup()
    const file = await drop('07_mưa.mp4', 'rain')
    const sha256 = await sha256Of(file)
    const claim = await imports.claim({
      path: 'resume.mp4',
      sourcePath: file,
      folder: 'Trang A_123',
      filename: '07_mưa.mp4',
      pageId: '123',
      kind: 'video',
      sha256,
    })
    await mkdir(join(tmp, 'media'), { recursive: true })
    await rename(file, join(tmp, 'media', 'resume.mp4'))
    vi.spyOn(imports, 'resumeExpired').mockResolvedValueOnce(claim)
    await svc.resume()
    expect(items[0]).toMatchObject({
      stage: 'linked',
      caption: 'Caption video',
    })
    expect(await readdir(join(inbox, 'Trang A_123'))).toEqual([])
    expect(create).toHaveBeenCalledTimes(1)
  })
  it('file đang do worker khác nhận thì để nguyên', async () => {
    const { svc, imports, drop, inbox, create } = setup()
    await svc.syncFolders()
    const file = join(inbox, 'a.mp4')
    await writeFile(file, videoBytes('a'))
    await svc.ingest(file)
    vi.spyOn(imports, 'claim').mockResolvedValueOnce(null)
    const second = await drop('a.mp4', 'a')
    await svc.ingest(second)
    expect(await readFile(second)).toEqual(videoBytes('a'))
    expect(create).not.toHaveBeenCalled()
  })
  it('khôi phục sau commit không tạo bài hoặc gọi Gemini lại', async () => {
    const captionVideo = vi.fn(async () => 'ok')
    const { svc, create, imports, pickFn } = setup({ captionVideo })
    vi.spyOn(imports, 'resumeExpired').mockResolvedValueOnce({
      id: '1',
      stage: 'ready',
      postId: 'post1',
      lease: '1',
      sourcePath: 'a.mp4',
    } as Claim)
    imports.update = vi.fn(async () => {})
    await svc.resume()
    expect(imports.update).toHaveBeenCalledWith('1', '1', { stage: 'linked' })
    expect(create).not.toHaveBeenCalled()
    expect(pickFn).not.toHaveBeenCalled()
    expect(captionVideo).not.toHaveBeenCalled()
  })
  it('không tính ảnh vào file chờ, không di chuyển ảnh, không gọi AI hay tạo bài', async () => {
    const captionVideo = vi.fn(async () => 'Không được gọi')
    const { svc, rows, create, drop, inbox } = setup({
      rule: RULE,
      captionVideo,
    })
    const images = await Promise.all(
      ['a.JPG', 'b.jpeg', 'c.png', 'd.webp', 'ảnh.gif', 'ghi chú.txt'].map(
        (name) => drop(name, 'ảnh'),
      ),
    )
    const clip = await drop('video.MOV', 'video')
    await writeFile(join(inbox, 'goc.jpg'), 'ảnh')
    expect(await svc.pendingFiles()).toEqual([clip])
    for (const file of images) {
      await svc.ingest(file)
      expect(await readFile(file, 'utf8')).toBe('ảnh')
    }
    expect((await svc.overview()).recent).toEqual([])
    expect(rows).toHaveLength(0)
    expect(create).not.toHaveBeenCalled()
    expect(captionVideo).not.toHaveBeenCalled()
    const fake = await drop('anh.mp4', 'placeholder')
    await writeFile(fake, Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
    await svc.ingest(fake)
    expect(captionVideo).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    await svc.ingest(clip)
    expect(create).toHaveBeenCalledTimes(1)
    expect(captionVideo).toHaveBeenCalledTimes(1)
  })

  it('trang không có quy tắc: target draft, không enqueue', async () => {
    const { svc, create, drop } = setup({ rule: null })
    await svc.ingest(await drop('a.mp4', 'x'))
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0]?.[1]).toEqual({ draft: true })
  })

  it('create lỗi giữ video trong kho và ghi lỗi cho đúng lần nhập', async () => {
    const { svc, create, drop, items } = setup({ rule: RULE })
    await svc.ingest(await drop('a.mp4', 'x'))
    create.mockRejectedValueOnce(new Error('db down'))
    await svc.ingest(await drop('a.mp4', 'x'))
    expect(items.map((item) => item.stage)).toEqual(['linked', 'failed'])
    expect((await svc.overview()).recent[0]?.result).toContain('lỗi:')
  })

  it('kết quả ghi bởi một service đọc được từ service khác dùng chung kho', async () => {
    const a = setup({ rule: RULE })
    const b = setup({ store: a.store })
    await a.svc.ingest(await a.drop('a.mp4', 'x'))
    const seen = (await b.svc.overview()).recent
    expect(seen).toHaveLength(1)
    expect(seen[0]?.file).toContain('a.mp4')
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
  it('mode = filename_link & filename_link_inline: chèn link trước #hashtag; Link Pool rỗng vẫn đăng không link kèm ghi chú', async () => {
    const linkPool = makePool('lp-1', 'link')

    const inlineCase = setup({
      captionVideo: async () => 'Phim hay #phim #hot',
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
      captionVideo: async () => 'Phim hay #phim',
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
      captionVideo: async () => 'Phim khong link',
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

  it('caption video nối link trước hashtag; comment giải {caption} (không link/hashtag) và {link} ưu tiên CommentPool.linkedLinkPoolId', async () => {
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
      captionVideo: async () => 'Nội dung gốc hay #phim #hot',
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
      captionVideo: async () => 'Ten tep #tag',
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
      imports: fakeImports().imports,
      captionVideo: async () => 'Caption video',
      settings: {
        get: async () => ({
          inboxDir: inbox,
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
            rule: null,
          },
        ],
      },
      pools: poolsSvc,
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
    await writeFile(filePath, videoBytes('vid-escaped-link'))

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
    imports: fakeImports(mediaRows).imports,
    captionVideo: async () => 'Caption video',
    settings: {
      get: async () => ({
        inboxDir: inbox,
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
          rule: null,
        },
      ],
    },
    pools: poolsSvc,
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
    await writeFile(p, /\.(mp4|mov)$/i.test(p) ? videoBytes(content) : content)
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
      { text: 'Câu số 5: Caption video', mediaId: null, mediaUrl: null },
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

describe('inboxService chống đăng trùng video', () => {
  it('video đã lên chính trang này thì giữ nháp, không tự đăng lại', async () => {
    const { svc, create, drop } = setup({
      rule: RULE,
      history: [{ pageId: '123', at: new Date('2026-12-01T10:00:00Z') }],
    })
    const result = await svc.ingest(await drop('clip.mp4', 'data'))
    expect(create.mock.calls[0]?.[1]).toEqual({ draft: true })
    expect(result).toContain('không tự đăng lại')
  })

  it('video có sẵn trong thư mục nhóm cũ hiện ở tổng quan, không vào hàng chờ', async () => {
    const { svc, drop } = setup({ rule: RULE })
    const file = await drop('clip.mp4', 'data', 'group_Nhom')
    const overview = await svc.overview()
    expect(overview.groupFolderFiles).toEqual([file])
    expect(await svc.pendingFiles()).not.toContain(file)
  })

  it('thư mục nhóm cũ: bỏ qua, giữ nguyên file và ghi lý do', async () => {
    const { svc, create, drop } = setup({ rule: RULE })
    const file = await drop('clip.mp4', 'data', 'group_Nhom')
    const result = await svc.ingest(file)
    expect(result).toContain(MSG_LEGACY_GROUP_FOLDER)
    expect(create).not.toHaveBeenCalled()
    await expect(stat(file)).resolves.toBeTruthy()
  })
})

function librarySetup(overrides: Partial<VideoCard> = {}) {
  const update = vi.fn(async () => ({ status: overrides.status ?? 'draft' }))
  const schedule = vi.fn(async () => ({
    scheduledAt: '2026-12-20T01:30:00.000Z',
  }))
  const unschedule = vi.fn(async () => ({ status: 'draft' }))
  const setCaption = vi.fn(async () => true)
  const captionVideo = vi.fn(async () => 'Caption Gemini')
  const video: VideoCard = {
    id: 'v1',
    mediaId: 'm1',
    available: true,
    filename: 'clip.mp4',
    folder: 'Trang A',
    pageId: '123',
    pageName: 'Trang A',
    caption: 'clip',
    captionSource: 'filename',
    reason: 'Gemini lỗi',
    status: 'draft',
    targetId: 't1',
    renderedContent: 'clip\nhttps://x.test/a',
    scheduledAt: null,
    durationSec: 10,
    createdAt: '2026-12-19T00:00:00.000Z',
    ...overrides,
  }
  const svc = createInboxService({
    imports: { setCaption } as unknown as VideoImportStore,
    listVideos: async () => ({
      items: [video],
      total: 1,
      pages: [],
      counts: {
        all: 1,
        processing: 0,
        needs_caption: 1,
        draft: 0,
        scheduled: 0,
        published: 0,
        failed: 0,
      },
    }),
    targets: { update, schedule, unschedule },
    captionVideo,
    settings: { get: async () => ({ inboxDir: tmp }) },
    pages: { list: async () => [] },
    pools: { pick: async () => null },
    posts: { create: vi.fn(), busyByPage: async () => ({}) },
    mediaDir: tmp,
    recent: { add: async () => {}, list: async () => [] },
  })
  return { svc, update, schedule, unschedule, setCaption, captionVideo }
}

describe('inboxService caption mới cho video trong kho', () => {
  it('sửa caption thay vào bài nháp (giữ link), không tự xếp lịch', async () => {
    const { svc, update, schedule, setCaption } = librarySetup()
    const result = await svc.updateCaption('v1', 'Caption mới')
    expect(setCaption).toHaveBeenCalledWith('v1', 'Caption mới', 'manual')
    expect(update).toHaveBeenCalledWith('t1', {
      renderedContent: 'Caption mới\nhttps://x.test/a',
    })
    expect(schedule).not.toHaveBeenCalled()
    expect(result).toEqual({
      caption: 'Caption mới',
      scheduledAt: null,
      note: null,
    })
  })

  it('AI viết lại caption của bài đã duyệt thì bài về nháp chờ duyệt lại', async () => {
    const { svc, unschedule, captionVideo } = librarySetup({
      status: 'queued',
      captionSource: 'gemini',
    })
    await svc.regenerateCaption('v1')
    expect(captionVideo).toHaveBeenCalledWith('m1', [], '123')
    expect(unschedule).toHaveBeenCalledWith('t1')
  })
})

describe('inboxService duyệt caption', () => {
  it('duyệt bài nháp có caption thì xếp lịch theo quy tắc trang', async () => {
    const { svc, schedule } = librarySetup({ captionSource: 'gemini' })
    const result = await svc.approveVideo('v1')
    expect(schedule).toHaveBeenCalledWith('t1')
    expect(result).toEqual({ scheduledAt: '2026-12-20T01:30:00.000Z' })
  })

  it('bỏ duyệt bài đang chờ đăng thì về nháp', async () => {
    const { svc, unschedule } = librarySetup({ status: 'queued' })
    await svc.unapproveVideo('v1')
    expect(unschedule).toHaveBeenCalledWith('t1')
  })
})
