import type { PageDto, PoolDto, PoolKind, ScheduleRule } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../lib/http-error'
import type {
  EffectiveCommentConfig,
  PoolItemRow,
  PoolsRepository,
} from '../pools/pools.repository'
import { createPoolsService } from '../pools/pools.service'
import type { PostsRepository } from './posts.repository'
import { createPostsService } from './posts.service'

const NOW = new Date('2026-12-08T10:00:00Z')

const page = (id: string, status: PageDto['status'] = 'active'): PageDto => ({
  id,
  name: `Trang ${id}`,
  pictureUrl: null,
  status,
  publishMode: 'tool',
  rule: null,
})

function setup(
  opts: {
    pages?: PageDto[]
    rule?: ScheduleRule
    media?: {
      id: string
      kind: 'image' | 'video'
      postId: string | null
      deletedAt?: Date | null
    }[]
    /** Kho giả: key `${pageId}:${kind}` ⇒ chuỗi bốc được hoặc object có linkItemId/baseText/linkedLinkPoolId. */
    pool?: Record<
      string,
      | string
      | {
          id: string
          text: string
          baseText?: string
          linkItemId?: string | null
          linkedLinkPoolId?: string | null
        }
    >
    /** Kho link gắn trực tiếp theo poolId (dùng cho peekFromPools). */
    poolById?: Record<string, { id: string; text: string } | null>
  } = {},
) {
  const pages = opts.pages ?? [page('p1'), page('p2')]
  const created: Parameters<PostsRepository['createWithTargets']>[0][] = []
  const posts: PostsRepository = {
    getMedia: async (ids) =>
      (opts.media ?? []).filter((m) => ids.includes(m.id)),
    busyByPage: async () => ({}),
    busyAll: async () => [],
    createWithTargets: async (input) => {
      created.push(input)
      return {
        postId: 'post1',
        targets: input.targets.map((t, i) => ({
          id: `t${i + 1}`,
          pageId: t.pageId,
          scheduledAt: t.scheduledAt,
        })),
      }
    },
  }
  const consume = vi.fn(async (_ids: string[]) => {})
  const peekMany = vi.fn(async (pageIds: string[], kind: string) =>
    Object.fromEntries(
      pageIds.map((id) => {
        const entry = opts.pool?.[`${id}:${kind}`]
        if (!entry) return [id, null]
        return [
          id,
          typeof entry === 'string'
            ? { id: `${id}-${kind}`, text: entry }
            : entry,
        ]
      }),
    ),
  )
  const peekFromPools = vi.fn(async (poolIdsByPage: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(poolIdsByPage).map(([pageId, poolId]) => [
        pageId,
        opts.poolById?.[poolId] ?? null,
      ]),
    ),
  )
  const enqueue = vi.fn(async (_id: string, _at: Date) => {})
  const svc = createPostsService({
    posts,
    pages: {
      list: async () => pages,
    },
    rules: { getEffectiveRule: async () => opts.rule ?? null },
    pools: { peekMany, peekFromPools, consume },
    settings: {
      getSchedulingParams: async () => ({
        spacingMinMinutes: 10,
        spacingMaxMinutes: 10,
        missedGraceHours: 6,
        missedPolicy: 'shift_next_slot' as const,
        globalGapMinutes: 0,
        jitterMinutes: 0,
      }),
    },
    enqueue,
    now: () => NOW,
    rng: () => 0,
  })
  return { svc, enqueue, created, peekMany, peekFromPools, consume }
}

const draft = {
  kind: 'text' as const,
  content: '{A|B}',
  mediaIds: [] as string[],
  pageIds: ['p1', 'p2'],
  schedule: { mode: 'now' as const },
}

async function status(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    if (e instanceof HttpError) return { status: e.status, message: e.message }
    throw e
  }
  return null
}

describe('posts.preview', () => {
  it('2 trang: chọn biến thể và giãn cách đúng', async () => {
    const { svc } = setup()
    const out = await svc.preview(draft)
    expect(out).toEqual([
      {
        pageId: 'p1',
        scheduledAt: '2026-12-08T10:00:00.000Z',
        renderedContent: 'A',
        renderedComment: null,
      },
      {
        pageId: 'p2',
        scheduledAt: '2026-12-08T10:10:00.000Z',
        renderedContent: 'A',
        renderedComment: null,
      },
    ])
  })

  it('trang token_invalid thì 400', async () => {
    const { svc } = setup({ pages: [page('p1'), page('p2', 'token_invalid')] })
    expect(await status(svc.preview(draft))).toMatchObject({ status: 400 })
  })

  it('slots mà trang không có khung giờ thì 400 và nêu tên trang', async () => {
    const { svc } = setup()
    const r = await status(
      svc.preview({ ...draft, schedule: { mode: 'slots' } }),
    )
    expect(r?.status).toBe(400)
    expect(r?.message).toContain('Trang p1')
  })

  it('slots dùng quy tắc hiệu lực của trang', async () => {
    const { svc } = setup({
      rule: {
        type: 'interval',
        intervalMinutes: 60,
        firstPostImmediately: true,
        quietHours: false,
      },
    })
    const out = await svc.preview({ ...draft, schedule: { mode: 'slots' } })
    expect(out.map((t) => t.pageId)).toEqual(['p1', 'p2'])
    expect(out[0]?.scheduledAt).toBe(NOW.toISOString())
  })

  it('nội dung sau render quá dài thì 400', async () => {
    const { svc } = setup()
    const r = await status(
      svc.preview({ ...draft, content: 'a'.repeat(63207) }),
    )
    expect(r?.status).toBe(400)
  })
})

describe('posts.preview bình luận', () => {
  it('firstComment sau render quá dài thì 400', async () => {
    const { svc } = setup()
    const r = await status(
      svc.preview({ ...draft, firstComment: 'a'.repeat(63207) }),
    )
    expect(r?.status).toBe(400)
  })
})

describe('posts.create', () => {
  const t1 = {
    pageId: 'p1',
    scheduledAt: '2026-12-08T11:00:00.000Z',
    renderedContent: 'A',
    renderedComment: null,
  }
  const t2 = {
    pageId: 'p2',
    scheduledAt: '2026-12-08T11:10:00.000Z',
    renderedContent: 'B',
    renderedComment: null,
  }
  const targets = [t1, t2]

  it('enqueue một lần cho mỗi target với đúng scheduledAt', async () => {
    const { svc, enqueue, created } = setup()
    const out = await svc.create({ ...draft, targets })
    expect(out).toEqual({ postId: 'post1', targetIds: ['t1', 't2'] })
    expect(enqueue).toHaveBeenCalledTimes(2)
    expect(enqueue).toHaveBeenNthCalledWith(1, 't1', new Date(t1.scheduledAt))
    expect(enqueue).toHaveBeenNthCalledWith(2, 't2', new Date(t2.scheduledAt))
    expect(created[0]?.targets[0]?.scheduledAt).toEqual(
      new Date(t1.scheduledAt),
    )
  })

  it('draft: target lưu trạng thái draft và không enqueue', async () => {
    const { svc, enqueue, created } = setup()
    await svc.create({ ...draft, targets }, { draft: true })
    expect(created[0]?.targets.map((t) => t.status)).toEqual(['draft', 'draft'])
    expect(enqueue).not.toHaveBeenCalled()
  })

  it('enqueue lỗi sau commit vẫn trả thành công', async () => {
    const { svc, enqueue } = setup()
    enqueue.mockRejectedValue(new Error('boss down'))
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const out = await svc.create({ ...draft, targets })
    expect(out).toEqual({ postId: 'post1', targetIds: ['t1', 't2'] })
    expect(enqueue).toHaveBeenCalledTimes(2)
    errSpy.mockRestore()
  })

  it('giờ quá khứ trong 5 phút thì kẹp về now, quá 5 phút thì 400', async () => {
    const { svc, enqueue } = setup()
    const near = { ...t1, scheduledAt: '2026-12-08T09:57:00.000Z' }
    await svc.create({ ...draft, pageIds: ['p1'], targets: [near] })
    expect(enqueue).toHaveBeenCalledWith('t1', NOW)
    const far = { ...t1, scheduledAt: '2026-12-08T09:50:00.000Z' }
    expect(
      await status(svc.create({ ...draft, pageIds: ['p1'], targets: [far] })),
    ).toMatchObject({ status: 400 })
  })

  it('nội dung target quá dài thì 400', async () => {
    const { svc } = setup()
    const t = { ...t1, renderedContent: 'a'.repeat(63207) }
    expect(
      await status(svc.create({ ...draft, pageIds: ['p1'], targets: [t] })),
    ).toMatchObject({ status: 400 })
  })

  it('target thiếu trang hoặc trang lặp thì 400', async () => {
    const { svc } = setup()
    expect(await status(svc.create({ ...draft, targets: [t1] }))).toMatchObject(
      { status: 400 },
    )
    expect(
      await status(svc.create({ ...draft, targets: [t1, t1] })),
    ).toMatchObject({ status: 400 })
  })

  it('bài text/link kèm media thì 400', async () => {
    const m = setup({ media: [{ id: 'm1', kind: 'image', postId: null }] })
    for (const kind of ['text', 'link'] as const) {
      expect(
        await status(
          m.svc.create({
            ...draft,
            kind,
            linkUrl: 'https://x.vn',
            pageIds: ['p1'],
            mediaIds: ['m1'],
            targets: [t1],
          }),
        ),
      ).toMatchObject({ status: 400 })
    }
  })

  it('media sai loại hoặc đã gắn bài khác thì 400', async () => {
    const photos = { ...draft, kind: 'photos' as const, pageIds: ['p1'] }
    const one = [t1]
    const a = setup({ media: [{ id: 'm1', kind: 'video', postId: null }] })
    expect(
      await status(a.svc.create({ ...photos, mediaIds: ['m1'], targets: one })),
    ).toMatchObject({ status: 400 })
    const b = setup({ media: [{ id: 'm1', kind: 'image', postId: 'x' }] })
    expect(
      await status(b.svc.create({ ...photos, mediaIds: ['m1'], targets: one })),
    ).toMatchObject({ status: 400 })
    const c = setup()
    expect(
      await status(c.svc.create({ ...photos, mediaIds: ['m1'], targets: one })),
    ).toMatchObject({ status: 400 })
    const ok = setup({ media: [{ id: 'm1', kind: 'image', postId: null }] })
    await ok.svc.create({ ...photos, mediaIds: ['m1'], targets: one })
    expect(ok.created[0]?.mediaIds).toEqual(['m1'])
  })
})

describe('kho nội dung trong preview/create', () => {
  const poolOpts = {
    pool: {
      'p1:caption': 'caption kho 1',
      'p2:caption': 'caption kho 2',
      'p1:comment': 'comment kho 1',
    },
  }

  it('preview: content/comment rỗng thì lấy từ kho kèm poolItemIds, không tiêu thụ', async () => {
    const { svc, consume } = setup(poolOpts)
    const out = await svc.preview({ ...draft, content: '' })
    expect(out.map((t) => t.renderedContent)).toEqual([
      'caption kho 1',
      'caption kho 2',
    ])
    expect(out[0]?.renderedComment).toBe('comment kho 1')
    expect(out[1]?.renderedComment).toBeNull()
    expect(out[0]?.poolItemIds).toEqual(['p1-caption', 'p1-comment'])
    expect(out[1]?.poolItemIds).toEqual(['p2-caption'])
    expect(consume).not.toHaveBeenCalled()
  })

  it('preview: kho rỗng thì caption để trống, không lỗi (bài ảnh)', async () => {
    const { svc } = setup({
      media: [{ id: 'm1', kind: 'image', postId: null }],
    })
    const out = await svc.preview({
      ...draft,
      kind: 'photos',
      mediaIds: ['m1'],
      content: '',
    })
    expect(out[0]?.renderedContent).toBe('')
  })

  it('preview: bài link không có linkUrl và không có kho link thì 400', async () => {
    const { svc } = setup()
    const r = await status(
      svc.preview({ ...draft, kind: 'link', content: 'x' }),
    )
    expect(r?.status).toBe(400)
  })

  it('preview: link lấy từ trang đầu có kho link, id chỉ ở target đầu', async () => {
    const { svc } = setup({ pool: { 'p2:link': 'https://b.vn' } })
    const out = await svc.preview({ ...draft, kind: 'link', content: 'x' })
    expect(out.map((t) => t.linkUrl)).toEqual(['https://b.vn', 'https://b.vn'])
    expect(out[0]?.poolItemIds).toEqual(['p2-link'])
    expect(out[1]?.poolItemIds).toBeUndefined()
  })

  it('create: dùng đúng chữ client gửi và tiêu thụ theo poolItemIds', async () => {
    const { svc, consume, created } = setup()
    await svc.create({
      ...draft,
      kind: 'link',
      content: '',
      targets: [
        {
          pageId: 'p1',
          scheduledAt: NOW.toISOString(),
          renderedContent: 'đã xem 1',
          renderedComment: 'cmt',
          poolItemIds: ['a', 'b'],
          linkUrl: 'https://a.vn',
        },
        {
          pageId: 'p2',
          scheduledAt: NOW.toISOString(),
          renderedContent: 'đã xem 2',
          renderedComment: null,
          poolItemIds: ['c'],
          linkUrl: 'https://a.vn',
        },
      ],
    })
    expect(created[0]?.post.linkUrl).toBe('https://a.vn')
    expect(created[0]?.targets.map((t) => t.renderedContent)).toEqual([
      'đã xem 1',
      'đã xem 2',
    ])
    expect(consume).toHaveBeenCalledWith(['a', 'b', 'c'])
  })

  it('create: bài text rỗng thì 400 và không tiêu thụ', async () => {
    const { svc, consume } = setup()
    const r = await status(
      svc.create({
        ...draft,
        content: '',
        targets: ['p1', 'p2'].map((pageId) => ({
          pageId,
          scheduledAt: NOW.toISOString(),
          renderedContent: '',
          renderedComment: null,
          poolItemIds: ['x'],
        })),
      }),
    )
    expect(r?.status).toBe(400)
    expect(consume).not.toHaveBeenCalled()
  })

  it('preview: peekMany caption kèm linkItemId dùng caption gốc (pre-link) cho {caption} và giải {link}, [d], [t]', async () => {
    const { svc, peekMany } = setup({
      pool: {
        'p1:caption': {
          id: 'cap-1',
          text: 'Nội dung hay\nhttps://a.vn/1\n#hot',
          baseText: 'Nội dung hay\n#hot',
          linkItemId: 'link-1',
        },
        'p1:comment': 'Xem: {caption} | {link}',
        'p1:link': 'https://cmt.vn/9',
        'p2:caption': 'Bài p2 #tag',
        'p2:comment': 'Hay lắm [d] [t]',
      },
    })
    const out = await svc.preview({ ...draft, content: '' })
    expect(out[0]).toMatchObject({
      pageId: 'p1',
      renderedContent: 'Nội dung hay\nhttps://a.vn/1\n#hot',
      renderedComment: 'Xem: Nội dung hay | https://cmt.vn/9',
      poolItemIds: ['cap-1', 'link-1', 'p1-comment', 'p1-link'],
    })
    // 2026-12-08T10:00:00Z -> 08/12/2026 17:00:00 (+07:00)
    expect(out[1]).toMatchObject({
      pageId: 'p2',
      renderedContent: 'Bài p2 #tag',
      renderedComment: 'Hay lắm 08/12/2026 17:00:00',
      poolItemIds: ['p2-caption', 'p2-comment'],
    })
    // Không gọi peek link cho p2 vì comment của p2 không chứa {link}
    expect(peekMany).toHaveBeenCalledWith(['p1'], 'link')
  })

  it('preview: comment ưu tiên Comment Pool.linkedLinkPoolId trước kho link của Page/Nhóm', async () => {
    const { svc, peekMany, peekFromPools } = setup({
      pool: {
        'p1:caption': 'Cap 1',
        'p1:comment': {
          id: 'cmt-1',
          text: 'Bình luận {link}',
          linkedLinkPoolId: 'lp-cmt',
        },
        'p1:link': 'https://page-link.vn/fallback',
        'p2:caption': 'Cap 2',
        'p2:comment': 'Fallback {link}',
        'p2:link': 'https://page-link.vn/p2',
      },
      poolById: {
        'lp-cmt': { id: 'cmt-link-1', text: 'https://cmt-linked.vn/1' },
      },
    })
    const out = await svc.preview({ ...draft, content: '' })
    expect(out[0]).toMatchObject({
      pageId: 'p1',
      renderedComment: 'Bình luận https://cmt-linked.vn/1',
      poolItemIds: ['p1-caption', 'cmt-1', 'cmt-link-1'],
    })
    expect(out[1]).toMatchObject({
      pageId: 'p2',
      renderedComment: 'Fallback https://page-link.vn/p2',
      poolItemIds: ['p2-caption', 'p2-comment', 'p2-link'],
    })
    expect(peekFromPools).toHaveBeenCalledWith({ p1: 'lp-cmt' })
    expect(peekMany).toHaveBeenCalledWith(['p2'], 'link')
  })

  it('preview: escaped \\{link\\} và \\[r] trong comment pool lẫn firstComment không tiêu thụ Link Pool và giữ nguyên literal', async () => {
    const { svc, peekMany, peekFromPools } = setup({
      pages: [page('p1')],
      pool: {
        'p1:caption': 'Cap 1',
        'p1:comment': 'Literal \\{link\\} \\[r] [d]',
        'p1:link': 'https://should-not-pick.vn',
      },
    })

    const fromPool = await svc.preview({
      ...draft,
      pageIds: ['p1'],
      content: '',
    })
    expect(fromPool[0]).toMatchObject({
      renderedComment: 'Literal {link} [r] 08/12/2026',
      poolItemIds: ['p1-caption', 'p1-comment'],
    })
    expect(peekFromPools).not.toHaveBeenCalled()
    expect(peekMany).not.toHaveBeenCalledWith(['p1'], 'link')

    const fromDraft = await svc.preview({
      ...draft,
      pageIds: ['p1'],
      content: 'Cap tay #tag',
      firstComment: 'Tay \\{link\\} và {link} \\[r] [d] {caption}',
    })
    expect(fromDraft[0]).toMatchObject({
      renderedComment:
        'Tay {link} và https://should-not-pick.vn [r] 08/12/2026 Cap tay',
      poolItemIds: ['p1-link'],
    })

    const fromDraftEscapedOnly = await svc.preview({
      ...draft,
      pageIds: ['p1'],
      content: 'Cap tay',
      firstComment: 'Chỉ literal \\{link\\} [d]',
    })
    expect(fromDraftEscapedOnly[0]?.renderedComment).toBe(
      'Chỉ literal {link} 08/12/2026',
    )
    expect(fromDraftEscapedOnly[0]?.poolItemIds).toBeUndefined()
  })
})

const UUID_CMT_IMG_1 = '11111111-1111-4111-8111-111111111111'
const UUID_CMT_IMG_2 = '22222222-2222-4222-8222-222222222222'
const UUID_CMT_ITEM_1 = '33333333-3333-4333-8333-333333333333'
const UUID_CMT_ITEM_2 = '44444444-4444-4444-8444-444444444444'
const UUID_LINK_ITEM_1 = '55555555-5555-4555-8555-555555555555'
const UUID_IMG_ITEM_1 = '66666666-6666-4666-8666-666666666666'

describe('comment nhiều tầng & ảnh comment trong preview/create', () => {
  it('manual multi-comment + image: preview render từng tầng + {link}/{caption}, create cho phép text/link không bind media.postId và reject ảnh không hợp lệ', async () => {
    const m = setup({
      pages: [page('p1')],
      media: [
        { id: UUID_CMT_IMG_1, kind: 'image', postId: null, deletedAt: null },
        { id: UUID_CMT_IMG_2, kind: 'image', postId: null, deletedAt: null },
        { id: 'vid-1', kind: 'video', postId: null, deletedAt: null },
        {
          id: 'used-img',
          kind: 'image',
          postId: 'other-post',
          deletedAt: null,
        },
        { id: 'del-img', kind: 'image', postId: null, deletedAt: NOW },
      ],
      pool: {
        'p1:link': { id: UUID_LINK_ITEM_1, text: 'https://p1.vn/deal' },
      },
    })

    const previewed = await m.svc.preview({
      ...draft,
      kind: 'text',
      pageIds: ['p1'],
      content: 'Bài hay #hot',
      comments: [
        { text: '{Chào|Hi} {caption} tại {link}', mediaId: UUID_CMT_IMG_1 },
        { text: '', mediaId: UUID_CMT_IMG_2 },
      ],
    })

    expect(previewed[0]?.renderedComment).toBe(
      'Chào Bài hay tại https://p1.vn/deal',
    )
    expect(previewed[0]?.renderedComments).toEqual([
      {
        text: 'Chào Bài hay tại https://p1.vn/deal',
        mediaId: UUID_CMT_IMG_1,
        mediaUrl: `/api/media/${UUID_CMT_IMG_1}/file`,
      },
      {
        text: '',
        mediaId: UUID_CMT_IMG_2,
        mediaUrl: `/api/media/${UUID_CMT_IMG_2}/file`,
      },
    ])
    expect(previewed[0]?.poolItemIds).toEqual([UUID_LINK_ITEM_1])

    await m.svc.create({
      ...draft,
      kind: 'text',
      pageIds: ['p1'],
      content: 'Bài hay #hot',
      comments: [
        { text: '{Chào|Hi} {caption} tại {link}', mediaId: UUID_CMT_IMG_1 },
        { text: '', mediaId: UUID_CMT_IMG_2 },
      ],
      targets: previewed,
    })

    expect(m.created[0]?.mediaIds).toEqual([])
    expect(m.created[0]?.post.comments).toEqual([
      { text: '{Chào|Hi} {caption} tại {link}', mediaId: UUID_CMT_IMG_1 },
      { text: '', mediaId: UUID_CMT_IMG_2 },
    ])
    expect(m.created[0]?.targets[0]?.renderedComments).toEqual(
      previewed[0]?.renderedComments,
    )
    expect(m.consume).toHaveBeenCalledWith([UUID_LINK_ITEM_1])

    // Link post cũng cho phép ảnh comment mà không lỗi mediaIds
    await m.svc.create({
      ...draft,
      kind: 'link',
      linkUrl: 'https://a.vn',
      pageIds: ['p1'],
      content: 'Xem link',
      targets: [
        {
          pageId: 'p1',
          scheduledAt: NOW.toISOString(),
          renderedContent: 'Xem link',
          renderedComment: '',
          renderedComments: [{ text: '', mediaId: UUID_CMT_IMG_1 }],
        },
      ],
    })
    expect(m.created[1]?.mediaIds).toEqual([])

    // Reject video, post-bound image, deleted image, missing image
    for (const badId of ['vid-1', 'used-img', 'del-img', 'missing-id']) {
      expect(
        await status(
          m.svc.create({
            ...draft,
            kind: 'text',
            pageIds: ['p1'],
            content: 'ok',
            targets: [
              {
                pageId: 'p1',
                scheduledAt: NOW.toISOString(),
                renderedContent: 'ok',
                renderedComment: 'hi',
                renderedComments: [{ text: 'hi', mediaId: badId }],
              },
            ],
          }),
        ),
      ).toMatchObject({ status: 400 })
    }
  })

  it('auto resolve multi-comment random + {link} & folder_named qua resolvePageComments: gom đủ poolItemIds và tiêu thụ khi create', async () => {
    const commentItems: PoolItemRow[] = [
      { id: UUID_CMT_ITEM_1, text: 'Tầng 1 {link}', usedRound: 0 },
      { id: UUID_CMT_ITEM_2, text: 'Tầng 2 {caption}', usedRound: 0 },
    ]
    const linkItems: PoolItemRow[] = [
      { id: UUID_LINK_ITEM_1, text: 'https://cmt-link.vn/1', usedRound: 0 },
    ]
    const imgItems: PoolItemRow[] = [
      {
        id: UUID_IMG_ITEM_1,
        text: '01_Anh_Dep.png',
        usedRound: 0,
        mediaId: UUID_CMT_IMG_1,
      },
    ]

    const cmtPool: PoolDto = {
      id: 'cp-1',
      kind: 'comment',
      name: 'Cmt',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 2,
    }
    const lnkPool: PoolDto = {
      id: 'lp-1',
      kind: 'link',
      name: 'Link',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 1,
    }
    const imgPool: PoolDto = {
      id: 'ip-1',
      kind: 'comment_image',
      name: 'Img',
      strategy: 'random',
      linkedLinkPoolId: null,
      itemCount: 1,
    }

    const commentCfgByPage: Record<string, EffectiveCommentConfig> = {
      p1: {
        mode: 'random',
        pool: cmtPool,
        commentCount: 2,
        imageMode: null,
        imagePool: null,
        imageCount: null,
        linkedLinkPool: null,
      },
      p2: {
        mode: null,
        pool: null,
        commentCount: null,
        imageMode: 'folder_named',
        imagePool: imgPool,
        imageCount: 1,
        linkedLinkPool: null,
      },
    }

    const allItems = [...commentItems, ...linkItems, ...imgItems]
    const poolsSvc = createPoolsService({
      repo: {
        getEffectiveContentConfig: async () => ({
          mode: null,
          pool: null,
          linkPool: null,
        }),
        getEffectiveCommentConfig: async (pageId: string) =>
          commentCfgByPage[pageId] as EffectiveCommentConfig,
        getEffectivePool: async (_p: string, kind: PoolKind) =>
          kind === 'link' ? lnkPool : null,
        getEffectiveItems: async (_p: string, kind: PoolKind) =>
          kind === 'link' ? linkItems : [],
        getPoolItems: async (poolId: string) =>
          poolId === 'cp-1'
            ? commentItems
            : poolId === 'lp-1'
              ? linkItems
              : poolId === 'ip-1'
                ? imgItems
                : [],
        getItemBySeq: async () => null,
        incrementUsed: vi.fn(async (ids: string[]) => {
          for (const id of ids) {
            const it = allItems.find((x) => x.id === id)
            if (it) it.usedRound += 1
          }
        }),
      } as unknown as PoolsRepository,
      existingOwnerIds: async () => ['p1', 'p2'],
      rng: () => 0,
    })

    const created: Parameters<PostsRepository['createWithTargets']>[0][] = []
    const svc = createPostsService({
      posts: {
        getMedia: async (ids) =>
          [
            {
              id: UUID_CMT_IMG_1,
              kind: 'image' as const,
              postId: null,
              deletedAt: null,
            },
          ].filter((m) => ids.includes(m.id)),
        busyByPage: async () => ({}),
        busyAll: async () => [],
        createWithTargets: async (input) => {
          created.push(input)
          return {
            postId: 'post1',
            targets: input.targets.map((t, i) => ({
              id: `t${i + 1}`,
              pageId: t.pageId,
              scheduledAt: t.scheduledAt,
            })),
          }
        },
      },
      pages: { list: async () => [page('p1'), page('p2')] },
      rules: { getEffectiveRule: async () => null },
      pools: poolsSvc,
      settings: {
        getSchedulingParams: async () => ({
          spacingMinMinutes: 10,
          spacingMaxMinutes: 10,
          missedGraceHours: 6,
          missedPolicy: 'shift_next_slot' as const,
          globalGapMinutes: 0,
          jitterMinutes: 0,
        }),
      },
      enqueue: async () => {},
      now: () => NOW,
      rng: () => 0,
    })

    const previewed = await svc.preview({
      ...draft,
      content: 'Cap gốc #tag',
      pageIds: ['p1', 'p2'],
    })

    expect(previewed[0]).toMatchObject({
      pageId: 'p1',
      renderedComment: 'Tầng 1 https://cmt-link.vn/1',
      renderedComments: [
        { text: 'Tầng 1 https://cmt-link.vn/1', mediaId: null, mediaUrl: null },
        { text: 'Tầng 2 Cap gốc', mediaId: null, mediaUrl: null },
      ],
      poolItemIds: [UUID_CMT_ITEM_1, UUID_CMT_ITEM_2, UUID_LINK_ITEM_1],
    })
    expect(previewed[1]).toMatchObject({
      pageId: 'p2',
      renderedComment: '01 Anh Dep',
      renderedComments: [
        {
          text: '01 Anh Dep',
          mediaId: UUID_CMT_IMG_1,
          mediaUrl: `/api/media/${UUID_CMT_IMG_1}/file`,
        },
      ],
      poolItemIds: [UUID_IMG_ITEM_1],
    })
    expect(allItems.every((i) => i.usedRound === 0)).toBe(true)

    await svc.create({
      ...draft,
      content: 'Cap gốc #tag',
      pageIds: ['p1', 'p2'],
      targets: previewed,
    })

    expect(commentItems.every((i) => i.usedRound === 1)).toBe(true)
    expect(linkItems[0]?.usedRound).toBe(1)
    expect(imgItems[0]?.usedRound).toBe(1)
    expect(created[0]?.targets[1]?.renderedComments).toEqual([
      {
        text: '01 Anh Dep',
        mediaId: UUID_CMT_IMG_1,
        mediaUrl: `/api/media/${UUID_CMT_IMG_1}/file`,
      },
    ])
  })
})
