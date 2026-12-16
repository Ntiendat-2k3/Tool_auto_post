import type { PoolDto } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { resolvePageComments } from './comment-resolver'
import type {
  EffectiveCommentConfig,
  PoolItemRow,
  PoolsRepository,
} from './pools.repository'
import { createPoolsService } from './pools.service'

const C_POOL_ID = '11111111-1111-4111-8111-111111111111'
const IMG_POOL_ID = '22222222-2222-4222-8222-222222222222'
const LINKED_LINK_ID = '33333333-3333-4333-8333-333333333333'
const PAGE_LINK_ID = '44444444-4444-4444-8444-444444444444'
const MEDIA_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const MEDIA_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

function makeHarness(
  cfg: EffectiveCommentConfig,
  data: {
    commentItems?: PoolItemRow[]
    imageItems?: PoolItemRow[]
    linkedLinkItems?: PoolItemRow[]
    pageLinkItems?: PoolItemRow[]
    pageLinkPool?: PoolDto | null
  } = {},
) {
  const commentItems = (data.commentItems ?? []).map((x) => ({ ...x }))
  const imageItems = (data.imageItems ?? []).map((x) => ({ ...x }))
  const linkedLinkItems = (data.linkedLinkItems ?? []).map((x) => ({ ...x }))
  const pageLinkItems = (data.pageLinkItems ?? []).map((x) => ({ ...x }))

  const allItems = [
    ...commentItems,
    ...imageItems,
    ...linkedLinkItems,
    ...pageLinkItems,
  ]

  const itemsByPool = (poolId: string): PoolItemRow[] => {
    if (poolId === C_POOL_ID) return commentItems
    if (poolId === IMG_POOL_ID) return imageItems
    if (poolId === LINKED_LINK_ID) return linkedLinkItems
    if (poolId === PAGE_LINK_ID) return pageLinkItems
    return []
  }

  const repo = {
    getEffectiveCommentConfig: async () => cfg,
    getEffectivePool: async (_pageId: string, kind: string) =>
      kind === 'link' ? (data.pageLinkPool ?? null) : null,
    getEffectiveItems: async (_pageId: string, kind: string) =>
      kind === 'link' ? pageLinkItems : kind === 'comment' ? commentItems : [],
    getPoolItems: async (poolId: string) => itemsByPool(poolId),
    getItemBySeq: async (poolId: string, seq: number) =>
      itemsByPool(poolId).find((x) => x.seq === seq) ?? null,
    markUsed: async (id: string, oldRound: number, newRound: number) => {
      const it = allItems.find((x) => x.id === id)
      if (it && it.usedRound === oldRound) {
        it.usedRound = newRound
        return true
      }
      return false
    },
    incrementUsed: vi.fn(async (ids: string[]) => {
      for (const id of ids) {
        const it = allItems.find((x) => x.id === id)
        if (it) it.usedRound += 1
      }
    }),
  } as unknown as PoolsRepository

  const pools = createPoolsService({
    repo,
    existingOwnerIds: async () => ['p1'],
    rng: () => 0,
  })

  return {
    pools,
    commentItems,
    imageItems,
    linkedLinkItems,
    pageLinkItems,
  }
}

const cmtPool = (
  strategy: 'random' | 'sequential' = 'random',
  linkedLinkPoolId: string | null = null,
): PoolDto => ({
  id: C_POOL_ID,
  kind: 'comment',
  name: 'Kho Cmt',
  strategy,
  linkedLinkPoolId,
  itemCount: 2,
})

const imgPool = (strategy: 'random' | 'sequential' = 'random'): PoolDto => ({
  id: IMG_POOL_ID,
  kind: 'comment_image',
  name: 'Kho Ảnh Cmt',
  strategy,
  linkedLinkPoolId: null,
  itemCount: 2,
})

const linkPool = (id: string, name: string): PoolDto => ({
  id,
  kind: 'link',
  name,
  strategy: 'random',
  linkedLinkPoolId: null,
  itemCount: 2,
})

describe('resolvePageComments (7 nhánh)', () => {
  it('nhánh 1: folder_silent — bốc imageCount ảnh, text rỗng, hỗ trợ consume & preview, cảnh báo khi kho rỗng', async () => {
    const h = makeHarness(
      {
        mode: null,
        pool: null,
        commentCount: null,
        imageMode: 'folder_silent',
        imagePool: imgPool('random'),
        imageCount: 2,
        linkedLinkPool: null,
      },
      {
        imageItems: [
          {
            id: 'img-1',
            text: '01_anh_mot.jpg',
            usedRound: 0,
            mediaId: MEDIA_1,
          },
          {
            id: 'img-2',
            text: '02_anh_hai.jpg',
            usedRound: 0,
            mediaId: MEDIA_2,
          },
        ],
      },
    )

    const preview = await resolvePageComments({ pools: h.pools }, 'p1', {
      baseCaption: 'Cap',
      consume: false,
      rng: () => 0,
    })
    expect(preview).toEqual({
      comments: [
        { text: '', mediaId: MEDIA_1, mediaUrl: `/api/media/${MEDIA_1}/file` },
        { text: '', mediaId: MEDIA_2, mediaUrl: `/api/media/${MEDIA_2}/file` },
      ],
      poolItemIds: ['img-1', 'img-2'],
      warnings: [],
    })
    expect(h.imageItems.map((i) => i.usedRound)).toEqual([0, 0])

    const consumed = await resolvePageComments({ pools: h.pools }, 'p1', {
      baseCaption: 'Cap',
      consume: true,
      rng: () => 0,
    })
    expect(consumed.comments).toHaveLength(2)
    expect(consumed.poolItemIds).toEqual([])
    expect(h.imageItems.map((i) => i.usedRound)).toEqual([1, 1])

    const empty = makeHarness({
      mode: null,
      pool: null,
      commentCount: null,
      imageMode: 'folder_silent',
      imagePool: imgPool('random'),
      imageCount: 1,
      linkedLinkPool: null,
    })
    const emptyRes = await resolvePageComments({ pools: empty.pools }, 'p1', {
      baseCaption: '',
      consume: false,
    })
    expect(emptyRes.comments).toEqual([])
    expect(emptyRes.warnings.length).toBeGreaterThan(0)
  })

  it('nhánh 2: folder_named — chuẩn hoá tên tệp ảnh thành text qua imageLabelFromFilename', async () => {
    const h = makeHarness(
      {
        mode: null,
        pool: null,
        commentCount: null,
        imageMode: 'folder_named',
        imagePool: imgPool('random'),
        imageCount: 1,
        linkedLinkPool: null,
      },
      {
        imageItems: [
          {
            id: 'img-1',
            text: '01_Ao-Thun_Dep.png',
            usedRound: 0,
            mediaId: MEDIA_1,
          },
        ],
      },
    )

    const res = await resolvePageComments({ pools: h.pools }, 'p1', {
      baseCaption: '',
      consume: false,
      rng: () => 0,
    })
    expect(res).toEqual({
      comments: [
        {
          text: '01 Ao Thun Dep',
          mediaId: MEDIA_1,
          mediaUrl: `/api/media/${MEDIA_1}/file`,
        },
      ],
      poolItemIds: ['img-1'],
      warnings: [],
    })
  })

  it('nhánh 3: imageMode = stt — thiếu STT -> missing_seq; thiếu câu -> missing_comment_seq; thiếu ảnh -> giữ chữ + warning; đủ cả hai -> render {caption} & {link}', async () => {
    const cfg: EffectiveCommentConfig = {
      mode: 'sequential',
      pool: cmtPool('sequential', LINKED_LINK_ID),
      commentCount: null,
      imageMode: 'stt',
      imagePool: imgPool('sequential'),
      imageCount: null,
      linkedLinkPool: linkPool(LINKED_LINK_ID, 'Link Cmt'),
    }

    const h1 = makeHarness(cfg, {
      commentItems: [
        {
          id: 'c-5',
          text: '{Chào|Hi} {caption} tại {link}',
          seq: 5,
          usedRound: 0,
        },
      ],
      imageItems: [
        {
          id: 'img-5',
          text: '05_anh.jpg',
          seq: 5,
          usedRound: 0,
          mediaId: MEDIA_1,
        },
      ],
      linkedLinkItems: [
        { id: 'l-1', text: 'https://linked.vn/5', usedRound: 0 },
      ],
      pageLinkItems: [{ id: 'pl-1', text: 'https://page.vn/1', usedRound: 0 }],
    })

    // Thiếu STT ở tên tệp -> missing_seq, không tiêu thụ gì
    const noSeq = await resolvePageComments({ pools: h1.pools }, 'p1', {
      baseCaption: 'Cap #tag',
      sourceFilename: 'khong_stt.jpg',
      consume: true,
    })
    expect(noSeq.skippedReason).toBe('missing_seq')
    expect(noSeq.comments).toEqual([])
    expect(h1.linkedLinkItems[0]?.usedRound).toBe(0)

    // Có STT 9 nhưng không có câu 9 -> missing_comment_seq
    const noComment = await resolvePageComments({ pools: h1.pools }, 'p1', {
      baseCaption: 'Cap #tag',
      sourceFilename: '09_video.mp4',
      consume: true,
    })
    expect(noComment.skippedReason).toBe('missing_comment_seq')
    expect(noComment.comments).toEqual([])

    // Đủ câu & ảnh STT 5 (preview consume: false) -> thu đủ 3 poolItemIds, ưu tiên linkedLinkPool, {caption} dùng pre-link baseCaption đã strip #hashtag
    const okPreview = await resolvePageComments({ pools: h1.pools }, 'p1', {
      baseCaption: 'Phim hay #hot',
      sourceFilename: '05_phim_hay.mp4',
      consume: false,
      rng: () => 0,
    })
    expect(okPreview).toEqual({
      comments: [
        {
          text: 'Chào Phim hay tại https://linked.vn/5',
          mediaId: MEDIA_1,
          mediaUrl: `/api/media/${MEDIA_1}/file`,
        },
      ],
      poolItemIds: ['c-5', 'img-5', 'l-1'],
      warnings: [],
    })
    expect(h1.commentItems[0]?.usedRound).toBe(0)
    expect(h1.imageItems[0]?.usedRound).toBe(0)
    expect(h1.linkedLinkItems[0]?.usedRound).toBe(0)
    expect(h1.pageLinkItems[0]?.usedRound).toBe(0)

    // Thiếu ảnh STT 5 -> vẫn giữ comment chữ kèm warning
    const hMissingImg = makeHarness(cfg, {
      commentItems: [{ id: 'c-5', text: 'Câu số 5', seq: 5, usedRound: 0 }],
      imageItems: [],
    })
    const missingImgRes = await resolvePageComments(
      { pools: hMissingImg.pools },
      'p1',
      {
        baseCaption: 'Cap',
        sourceFilename: '05_phim.mp4',
        consume: true,
        rng: () => 0,
      },
    )
    expect(missingImgRes).toEqual({
      comments: [{ text: 'Câu số 5', mediaId: null, mediaUrl: null }],
      poolItemIds: [],
      warnings: ['Thiếu ảnh comment STT 5'],
    })
    expect(hMissingImg.commentItems[0]?.usedRound).toBe(1)
  })

  it('nhánh 4: mode = filename — trích comment từ sourceFilename, bỏ #hashtag, không kèm ảnh', async () => {
    const h = makeHarness({
      mode: 'filename',
      pool: null,
      commentCount: null,
      imageMode: null,
      imagePool: null,
      imageCount: null,
      linkedLinkPool: null,
    })

    const res = await resolvePageComments({ pools: h.pools }, 'p1', {
      baseCaption: '',
      sourceFilename: 'C:\\inbox\\02_Canh_Chua-Ca_Loc #monngon.mp4',
      consume: false,
    })
    expect(res).toEqual({
      comments: [
        { text: '02 Canh Chua Ca Loc', mediaId: null, mediaUrl: null },
      ],
      poolItemIds: [],
      warnings: [],
    })

    const noFile = await resolvePageComments({ pools: h.pools }, 'p1', {
      baseCaption: '',
      consume: false,
    })
    expect(noFile.comments).toEqual([])
  })

  it('nhánh 5: mode = sequential (không ảnh) — khớp seq, trả skippedReason nếu thiếu, không tiêu thụ link khi escaped \\{link\\}', async () => {
    const h = makeHarness(
      {
        mode: 'sequential',
        pool: cmtPool('sequential'),
        commentCount: null,
        imageMode: null,
        imagePool: null,
        imageCount: null,
        linkedLinkPool: null,
      },
      {
        commentItems: [
          {
            id: 'c-2',
            text: 'Xem \\{link\\} {caption}',
            seq: 2,
            usedRound: 0,
          },
        ],
        pageLinkPool: linkPool(PAGE_LINK_ID, 'Link Trang'),
        pageLinkItems: [
          { id: 'pl-1', text: 'https://page.vn/1', usedRound: 0 },
        ],
      },
    )

    const missing = await resolvePageComments({ pools: h.pools }, 'p1', {
      baseCaption: 'Cap',
      sourceFilename: 'abc.jpg',
      consume: true,
    })
    expect(missing.skippedReason).toBe('missing_seq')

    const ok = await resolvePageComments({ pools: h.pools }, 'p1', {
      baseCaption: 'Nội dung gốc #tag',
      sourceFilename: '02_abc.jpg',
      consume: true,
      rng: () => 0,
    })
    expect(ok).toEqual({
      comments: [
        { text: 'Xem {link} Nội dung gốc', mediaId: null, mediaUrl: null },
      ],
      poolItemIds: [],
      warnings: [],
    })
    // Escaped \{link\} không tiêu thụ kho link
    expect(h.pageLinkItems[0]?.usedRound).toBe(0)
  })

  it('nhánh 6: mode = random — bốc commentCount câu, giải {link} riêng từng câu (chỉ khi có {link} chưa escape), thu đủ poolItemIds khi consume = false', async () => {
    const h = makeHarness(
      {
        mode: 'random',
        pool: cmtPool('random'),
        commentCount: 3,
        imageMode: null,
        imagePool: null,
        imageCount: null,
        linkedLinkPool: null,
      },
      {
        commentItems: [
          { id: 'c-1', text: 'Tầng 1: {link}', usedRound: 0 },
          { id: 'c-2', text: 'Tầng 2: \\{link\\} {caption}', usedRound: 0 },
          { id: 'c-3', text: 'Tầng 3: {link}', usedRound: 0 },
        ],
        pageLinkPool: linkPool(PAGE_LINK_ID, 'Link Trang'),
        pageLinkItems: [
          { id: 'pl-1', text: 'https://page.vn/1', usedRound: 0 },
          { id: 'pl-2', text: 'https://page.vn/2', usedRound: 0 },
        ],
      },
    )

    const preview = await resolvePageComments({ pools: h.pools }, 'p1', {
      baseCaption: 'Caption gốc #x',
      consume: false,
      rng: () => 0,
    })
    expect(preview.comments).toEqual([
      {
        text: 'Tầng 1: https://page.vn/1',
        mediaId: null,
        mediaUrl: null,
      },
      {
        text: 'Tầng 2: {link} Caption gốc',
        mediaId: null,
        mediaUrl: null,
      },
      {
        text: 'Tầng 3: https://page.vn/2',
        mediaId: null,
        mediaUrl: null,
      },
    ])
    // Chỉ thu 2 linkItemId cho tầng 1 và tầng 3 (tầng 2 escape \{link\})
    expect(preview.poolItemIds).toEqual(['c-1', 'c-2', 'c-3', 'pl-1', 'pl-2'])
    expect(h.commentItems.every((i) => i.usedRound === 0)).toBe(true)
    expect(h.pageLinkItems.every((i) => i.usedRound === 0)).toBe(true)

    // consume: true -> chỉ tiêu thụ 2 link
    const consumed = await resolvePageComments({ pools: h.pools }, 'p1', {
      baseCaption: 'Caption gốc #x',
      consume: true,
      rng: () => 0,
    })
    expect(consumed.comments).toHaveLength(3)
    expect(h.commentItems.every((i) => i.usedRound === 1)).toBe(true)
    expect(h.pageLinkItems.every((i) => i.usedRound === 1)).toBe(true)
  })

  it('nhánh 7: mode = none hoặc chưa cấu hình -> trả mảng rỗng', async () => {
    const hNone = makeHarness({
      mode: 'none',
      pool: null,
      commentCount: null,
      imageMode: null,
      imagePool: null,
      imageCount: null,
      linkedLinkPool: null,
    })
    expect(
      await resolvePageComments({ pools: hNone.pools }, 'p1', {
        baseCaption: 'Cap',
        consume: false,
      }),
    ).toEqual({ comments: [], poolItemIds: [], warnings: [] })

    const hUnset = makeHarness({
      mode: null,
      pool: null,
      commentCount: null,
      imageMode: null,
      imagePool: null,
      imageCount: null,
      linkedLinkPool: null,
    })
    expect(
      await resolvePageComments({ pools: hUnset.pools }, 'p1', {
        baseCaption: 'Cap',
        consume: false,
      }),
    ).toEqual({ comments: [], poolItemIds: [], warnings: [] })
  })
})
