import type { PageDto, TargetStatus } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../lib/http-error'
import type { TargetCommentRow } from './target-comments.repository'
import type { TargetRow, TargetsRepository } from './targets.repository'
import { createTargetsService } from './targets.service'

const NOW = new Date('2026-12-08T10:00:00Z')

function row(id: string, status: TargetStatus, over: Partial<TargetRow> = {}) {
  return {
    id,
    postId: 'post1',
    pageId: 'p1',
    pageName: 'Trang 1',
    kind: 'text',
    scheduledAt: new Date('2026-12-08T09:00:00Z'),
    originalScheduledAt: new Date('2026-12-08T09:00:00Z'),
    status,
    attempts: 3,
    renderedContent: 'xin chào',
    renderedComment: null,
    fbPostId: null,
    permalink: null,
    errorCode: status === 'failed' ? 'x' : null,
    errorMessage: status === 'failed' ? 'lỗi' : null,
    commentWarning: null,
    note: null,
    publishedAt: null,
    ...over,
  } satisfies TargetRow
}

function setup(
  rows: TargetRow[],
  invalid: PageDto[] = [],
  postLookup?: {
    content: string
    firstComment: string | null
    linkUrl?: string | null
  },
) {
  const store = new Map(rows.map((r) => [r.id, { ...r }]))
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
    failedCount: async () => 2,
  }
  const enqueue = vi.fn(async (_id: string, _at: Date) => {})
  const svc = createTargetsService({
    targets,
    posts: {
      get: async () =>
        postLookup ?? { content: '{A|B}', firstComment: '{C|D}' },
    },
    pages: {
      list: async () => [
        ...invalid,
        {
          id: 'ok',
          name: 'ok',
          pictureUrl: null,
          status: 'active',
          publishMode: 'tool',
          rule: null,
        },
      ],
    },
    enqueue,
    rules: {
      getEffectiveRule: async () => ({
        type: 'interval',
        intervalMinutes: 60,
        firstPostImmediately: false,
        quietHours: false,
      }),
    },
    busyByPage: async () => ({ p1: [new Date('2026-12-08T11:00:00Z')] }),
    now: () => NOW,
    rng: () => 0.99,
  })
  return { svc, store, enqueue }
}

async function code(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    if (e instanceof HttpError) return `${e.status}:${e.code}`
    throw e
  }
  return null
}

describe('targets.update', () => {
  it('publishing hoặc published thì 409', async () => {
    const { svc } = setup([row('a', 'publishing'), row('b', 'published')])
    expect(await code(svc.update('a', { renderedContent: 'x' }))).toBe(
      '409:conflict',
    )
    expect(await code(svc.update('b', { renderedContent: 'x' }))).toBe(
      '409:conflict',
    )
  })

  it('không tồn tại thì 404', async () => {
    const { svc } = setup([])
    expect(await code(svc.update('zz', { renderedContent: 'x' }))).toBe(
      '404:not_found',
    )
    expect(await code(svc.cancel('zz'))).toBe('404:not_found')
  })

  it('đổi giờ target queued: enqueue lại, cập nhật cả originalScheduledAt', async () => {
    const { svc, store, enqueue } = setup([row('a', 'queued')])
    const at = '2026-12-08T12:00:00.000Z'
    const dto = await svc.update('a', { scheduledAt: at })
    expect(enqueue).toHaveBeenCalledWith('a', new Date(at))
    expect(store.get('a')?.originalScheduledAt).toEqual(new Date(at))
    expect(dto.scheduledAt).toBe(at)
  })

  it('đổi giờ target failed thì về queued, attempts 0, xoá lỗi', async () => {
    const { svc, store } = setup([row('a', 'failed')])
    await svc.update('a', { scheduledAt: '2026-12-08T12:00:00.000Z' })
    expect(store.get('a')).toMatchObject({
      status: 'queued',
      attempts: 0,
      errorCode: null,
      errorMessage: null,
    })
  })

  it('chỉ sửa nội dung thì không enqueue; giờ quá khứ hoặc nội dung dài thì 400', async () => {
    const { svc, enqueue } = setup([row('a', 'queued')])
    await svc.update('a', { renderedContent: 'mới' })
    expect(enqueue).not.toHaveBeenCalled()
    expect(
      await code(svc.update('a', { scheduledAt: '2026-12-08T09:00:00.000Z' })),
    ).toBe('400:invalid_input')
    expect(
      await code(svc.update('a', { renderedContent: 'a'.repeat(63207) })),
    ).toBe('400:invalid_input')
    expect(
      await code(svc.update('a', { renderedComment: 'a'.repeat(63207) })),
    ).toBe('400:invalid_input')
  })
})

describe('targets.schedule', () => {
  it('xếp lịch bài nháp theo quy tắc: sau bài queued cuối 1 giờ, queued, enqueue', async () => {
    const { svc, store, enqueue } = setup([row('d', 'draft')])
    const out = await svc.schedule('d')
    const at = new Date('2026-12-08T12:00:00Z')
    expect(out.status).toBe('queued')
    expect(store.get('d')).toMatchObject({
      status: 'queued',
      scheduledAt: at,
      originalScheduledAt: at,
    })
    expect(enqueue).toHaveBeenCalledWith('d', at)
  })
})

describe('targets.unschedule', () => {
  it('bỏ duyệt bài queued: về nháp; bài đang đăng thì 409', async () => {
    const { svc, store } = setup([row('q', 'queued'), row('p', 'publishing')])
    const out = await svc.unschedule('q')
    expect(out.status).toBe('draft')
    expect(store.get('q')?.status).toBe('draft')
    expect(await code(svc.unschedule('p'))).toBe('409:conflict')
  })
})

describe('targets.retry / cancel', () => {
  it('retry target failed: queued, attempts 0, errorMessage null, enqueue', async () => {
    const { svc, store, enqueue } = setup([row('a', 'failed')])
    await svc.retry('a')
    expect(store.get('a')).toMatchObject({
      status: 'queued',
      attempts: 0,
      errorMessage: null,
      scheduledAt: NOW,
      originalScheduledAt: NOW,
    })
    expect(enqueue).toHaveBeenCalledWith('a', NOW)
  })

  it('retry target queued thì 409; at quá khứ thì 400', async () => {
    const { svc } = setup([row('a', 'queued'), row('b', 'failed')])
    expect(await code(svc.retry('a'))).toBe('409:conflict')
    expect(await code(svc.retry('b', new Date('2026-12-08T09:00:00Z')))).toBe(
      '400:invalid_input',
    )
  })

  it('cancel target published thì 409, queued thì cancelled', async () => {
    const { svc, store } = setup([row('a', 'published'), row('b', 'queued')])
    expect(await code(svc.cancel('a'))).toBe('409:conflict')
    await svc.cancel('b')
    expect(store.get('b')?.status).toBe('cancelled')
  })

  it('huỷ bài nháp thì cancelled', async () => {
    const { svc, store } = setup([row('d', 'draft')])
    await svc.cancel('d')
    expect(store.get('d')?.status).toBe('cancelled')
  })
})

describe('targets khác', () => {
  it('freshVariant chọn lại biến thể, không lưu', async () => {
    const { svc, store } = setup([row('a', 'queued')])
    expect(await svc.freshVariant('a')).toEqual({
      renderedContent: 'B',
      renderedComment: 'D',
      renderedComments: [{ text: 'D', mediaId: null, mediaUrl: null }],
    })
    expect(store.get('a')?.renderedContent).toBe('xin chào')
  })

  it('freshVariant truyền now, caption và link vào renderSpintax', async () => {
    const { svc } = setup([row('a', 'queued')], [], {
      content: 'Tin ngày [d] lúc [t] {A|B} #tag',
      firstComment: 'Xem {caption} tại {link}',
      linkUrl: 'https://a.vn/1',
    })
    expect(await svc.freshVariant('a')).toEqual({
      renderedContent: 'Tin ngày 08/12/2026 lúc 17:00:00 B #tag',
      renderedComment:
        'Xem Tin ngày 08/12/2026 lúc 17:00:00 B tại https://a.vn/1',
      renderedComments: [
        {
          text: 'Xem Tin ngày 08/12/2026 lúc 17:00:00 B tại https://a.vn/1',
          mediaId: null,
          mediaUrl: null,
        },
      ],
    })
  })

  it('freshVariant với bài media không có caption truyền chuỗi rỗng thay vì giữ literal {caption}', async () => {
    const { svc } = setup(
      [row('a', 'queued', { kind: 'photos', renderedContent: '' })],
      [],
      {
        content: '',
        firstComment: 'Bình luận:{caption}!',
        linkUrl: null,
      },
    )
    expect(await svc.freshVariant('a')).toEqual({
      renderedContent: '',
      renderedComment: 'Bình luận:!',
      renderedComments: [
        { text: 'Bình luận:!', mediaId: null, mediaUrl: null },
      ],
    })
  })

  it('dashboard gom số liệu và trang token_invalid', async () => {
    const bad: PageDto = {
      id: 'x',
      name: 'X',
      pictureUrl: null,
      status: 'token_invalid',
      publishMode: 'tool',
      rule: null,
    }
    const { svc } = setup([], [bad])
    const d = await svc.dashboard()
    expect(d.failedCount).toBe(2)
    expect(d.invalidPages).toEqual([bad])
  })
})

const MEDIA_IMG_1 = '11111111-1111-4111-8111-111111111111'
const MEDIA_VIDEO = '22222222-2222-4222-8222-222222222222'
const MEDIA_USED = '33333333-3333-4333-8333-333333333333'
const MEDIA_DELETED = '44444444-4444-4444-8444-444444444444'

describe('targets đợt 2 (cancel/update/freshVariant/backfillComments)', () => {
  it('cancel đánh dấu pending/failed comments thành cancelled', async () => {
    const store = new Map([
      ['a', row('a', 'queued')],
      ['b', row('b', 'published', { fbPostId: 'fb_b' })],
    ])
    const cancelPending = vi.fn(async () => 2)
    const svc = createTargetsService({
      targets: {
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
      },
      posts: { get: async () => null },
      pages: { list: async () => [] },
      enqueue: async () => {},
      rules: { getEffectiveRule: async () => null },
      busyByPage: async () => ({}),
      targetComments: {
        listForTarget: async () => [],
        listForTargets: async () => ({}),
        insertMany: async () => [],
        replacePending: async () => [],
        cancelPending,
        hasPendingOrFailed: async () => false,
        claimAndMark: async () => false,
        maxOrderIndex: async () => -1,
      },
      now: () => NOW,
      rng: () => 0.99,
    })

    await svc.cancel('a')
    expect(cancelPending).toHaveBeenCalledWith('a')

    expect(await code(svc.cancel('b'))).toBe('409:conflict')
    expect(cancelPending).toHaveBeenCalledTimes(1)
  })

  it('update hỗ trợ comments nhiều tầng + kiểm tra mediaId và đồng bộ legacy renderedComment', async () => {
    const store = new Map([['a', row('a', 'queued')]])
    const replacePending = vi.fn(async () => [])
    const svc = createTargetsService({
      targets: {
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
      },
      posts: {
        get: async () => null,
        getMedia: async (ids) =>
          ids
            .map((id) => {
              if (id === MEDIA_IMG_1)
                return {
                  id,
                  kind: 'image' as const,
                  postId: null,
                  deletedAt: null,
                }
              if (id === MEDIA_VIDEO)
                return {
                  id,
                  kind: 'video' as const,
                  postId: null,
                  deletedAt: null,
                }
              if (id === MEDIA_USED)
                return {
                  id,
                  kind: 'image' as const,
                  postId: 'p-other',
                  deletedAt: null,
                }
              if (id === MEDIA_DELETED)
                return {
                  id,
                  kind: 'image' as const,
                  postId: null,
                  deletedAt: NOW,
                }
              return null
            })
            .filter((x): x is NonNullable<typeof x> => x !== null),
      },
      pages: { list: async () => [] },
      enqueue: async () => {},
      rules: { getEffectiveRule: async () => null },
      busyByPage: async () => ({}),
      targetComments: {
        listForTarget: async () => [],
        listForTargets: async () => ({}),
        insertMany: async () => [],
        replacePending,
        cancelPending: async () => 0,
        hasPendingOrFailed: async () => false,
        claimAndMark: async () => false,
        maxOrderIndex: async () => -1,
      },
      now: () => NOW,
      rng: () => 0.99,
    })

    // mediaId không hợp lệ -> 400
    expect(
      await code(
        svc.update('a', { comments: [{ text: 'ok', mediaId: MEDIA_VIDEO }] }),
      ),
    ).toBe('400:invalid_input')
    expect(
      await code(
        svc.update('a', { comments: [{ text: 'ok', mediaId: MEDIA_USED }] }),
      ),
    ).toBe('400:invalid_input')
    expect(
      await code(
        svc.update('a', { comments: [{ text: 'ok', mediaId: MEDIA_DELETED }] }),
      ),
    ).toBe('400:invalid_input')
    expect(replacePending).not.toHaveBeenCalled()

    // comments nhiều tầng hợp lệ
    await svc.update('a', {
      comments: [
        { text: '', mediaId: MEDIA_IMG_1 },
        { text: 'Tầng 2', mediaId: null },
      ],
    })
    expect(store.get('a')?.renderedComment).toBe('')
    expect(replacePending).toHaveBeenLastCalledWith('a', [
      { text: '', mediaId: MEDIA_IMG_1 },
      { text: 'Tầng 2', mediaId: null },
    ])

    // legacy renderedComment đồng bộ sang post_target_comments
    await svc.update('a', { renderedComment: 'Một dòng' })
    expect(store.get('a')?.renderedComment).toBe('Một dòng')
    expect(replacePending).toHaveBeenLastCalledWith('a', [
      { text: 'Một dòng', mediaId: null },
    ])

    await svc.update('a', { renderedComment: null })
    expect(store.get('a')?.renderedComment).toBeNull()
    expect(replacePending).toHaveBeenLastCalledWith('a', [])
  })

  it('freshVariant re-roll posts.comments nhiều tầng hoặc gọi resolvePageComments (consume: false)', async () => {
    const store = new Map([
      ['a', row('a', 'queued', { renderedContent: 'Nội dung cũ' })],
      ['b', row('b', 'queued', { postId: 'post2', renderedContent: 'Cũ' })],
    ])
    const resolveComments = vi.fn(async () => ({
      comments: [
        {
          text: 'Auto {01}',
          mediaId: MEDIA_IMG_1,
          mediaUrl: `/api/media/${MEDIA_IMG_1}/file`,
        },
      ],
      poolItemIds: ['item1'],
      warnings: [],
    }))
    const svc = createTargetsService({
      targets: {
        list: async () => [...store.values()],
        get: async (id) => store.get(id) ?? null,
        updateIf: async () => false,
        upcoming: async () => [],
        recentPublished: async () => [],
        removeFromQueue: async () => [],
        failedCount: async () => 0,
      },
      posts: {
        get: async (postId) =>
          postId === 'post1'
            ? {
                content: '{X|Y}',
                firstComment: null,
                linkUrl: 'https://go.vn',
                comments: [
                  { text: '{1|2} {caption}', mediaId: MEDIA_IMG_1 },
                  { text: 'Xem {link}', mediaId: null },
                ],
                sourceFilename: null,
              }
            : {
                content: 'Tin {A|B}',
                firstComment: null,
                linkUrl: null,
                comments: null,
                sourceFilename: '03_clip.mp4',
              },
      },
      pages: { list: async () => [] },
      enqueue: async () => {},
      rules: { getEffectiveRule: async () => null },
      busyByPage: async () => ({}),
      pools: {
        getEffectiveCommentConfig: async () => ({
          mode: 'sequential',
          pool: null,
          commentCount: null,
          imageMode: null,
          imagePool: null,
          imageCount: null,
          linkedLinkPool: null,
        }),
        getEffectivePool: async () => null,
        getItemBySeq: async () => null,
        pickManyFromPool: async () => [],
        peekManyFromPool: async () => [],
      },
      resolvePageComments: resolveComments,
      now: () => NOW,
      rng: () => 0.99,
    })

    const v1 = await svc.freshVariant('a')
    expect(v1).toEqual({
      renderedContent: 'Y',
      renderedComment: '2 Y',
      renderedComments: [
        {
          text: '2 Y',
          mediaId: MEDIA_IMG_1,
          mediaUrl: `/api/media/${MEDIA_IMG_1}/file`,
        },
        {
          text: 'Xem https://go.vn',
          mediaId: null,
          mediaUrl: null,
        },
      ],
    })

    const v2 = await svc.freshVariant('b')
    expect(resolveComments).toHaveBeenCalledWith(
      expect.anything(),
      'p1',
      expect.objectContaining({
        baseCaption: 'Tin B',
        sourceFilename: '03_clip.mp4',
        consume: false,
      }),
    )
    expect(v2).toEqual({
      renderedContent: 'Tin B',
      renderedComment: 'Auto {01}',
      renderedComments: [
        {
          text: 'Auto {01}',
          mediaId: MEDIA_IMG_1,
          mediaUrl: `/api/media/${MEDIA_IMG_1}/file`,
        },
      ],
    })
  })

  it('backfillComments lọc published+fbPostId, xử lý onlyIfEmpty, use_page_config/manual, transaction commit trước enqueueBackfill', async () => {
    const events: string[] = []
    const store = new Map<string, TargetRow>([
      [
        't-ok-1',
        row('t-ok-1', 'published', {
          postId: 'p-seq-ok',
          pageId: 'page-1',
          fbPostId: 'fb_1',
          renderedContent: 'Cap 1',
          renderedComment: null,
        }),
      ],
      [
        't-ok-2',
        row('t-ok-2', 'published', {
          postId: 'p-failed-prev',
          pageId: 'page-1',
          fbPostId: 'fb_2',
          renderedContent: 'Cap 2',
          renderedComment: 'cũ lỗi',
          commentWarning: 'Lỗi comment cũ',
        }),
      ],
      [
        't-queued',
        row('t-queued', 'queued', {
          postId: 'p-seq-ok',
          fbPostId: null,
        }),
      ],
      [
        't-no-fb',
        row('t-no-fb', 'published', {
          postId: 'p-seq-ok',
          fbPostId: null,
        }),
      ],
      [
        't-has-posted',
        row('t-has-posted', 'published', {
          postId: 'p-seq-ok',
          fbPostId: 'fb_3',
        }),
      ],
      [
        't-has-legacy',
        row('t-has-legacy', 'published', {
          postId: 'p-seq-ok',
          fbPostId: 'fb_4',
          renderedComment: 'Đã comment v1',
          commentWarning: null,
        }),
      ],
      [
        't-missing-file',
        row('t-missing-file', 'published', {
          postId: 'p-no-file',
          pageId: 'page-fn',
          fbPostId: 'fb_5',
        }),
      ],
      [
        't-missing-seq',
        row('t-missing-seq', 'published', {
          postId: 'p-no-seq',
          pageId: 'page-seq',
          fbPostId: 'fb_6',
        }),
      ],
    ])

    const commentStore = new Map<
      string,
      Array<{
        id: string
        targetId: string
        orderIndex: number
        text: string
        mediaId: string | null
        mediaPath: string | null
        status: 'pending' | 'posted' | 'failed' | 'cancelled'
        fbCommentId: string | null
        postedAt: Date | null
        errorCode: string | null
        errorMessage: string | null
        createdAt: Date
        updatedAt: Date
      }>
    >([
      [
        't-ok-2',
        [
          {
            id: 'old-1',
            targetId: 't-ok-2',
            orderIndex: 2,
            text: 'failed row',
            mediaId: null,
            mediaPath: null,
            status: 'failed',
            fbCommentId: null,
            postedAt: null,
            errorCode: '368',
            errorMessage: 'err',
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      ],
      [
        't-has-posted',
        [
          {
            id: 'old-2',
            targetId: 't-has-posted',
            orderIndex: 0,
            text: 'posted',
            mediaId: null,
            mediaPath: null,
            status: 'posted',
            fbCommentId: 'fb_c',
            postedAt: NOW,
            errorCode: null,
            errorMessage: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      ],
    ])

    const insertMany = vi.fn(
      async (
        rows: Array<{
          targetId: string
          orderIndex: number
          text: string
          mediaId?: string | null
          status?: 'pending' | 'posted' | 'failed' | 'cancelled'
        }>,
      ) => {
        events.push(
          `insert:${rows.map((r) => `${r.targetId}#${r.orderIndex}`).join(',')}`,
        )
        return rows.map((r, i) => ({
          id: `new-${i}`,
          targetId: r.targetId,
          orderIndex: r.orderIndex,
          text: r.text,
          mediaId: r.mediaId ?? null,
          mediaPath: null,
          status: r.status ?? ('pending' as const),
          fbCommentId: null,
          postedAt: null,
          errorCode: null,
          errorMessage: null,
          createdAt: NOW,
          updatedAt: NOW,
        }))
      },
    )

    const enqueueBackfill = vi.fn(async (id: string, at: Date) => {
      events.push(`enqueue:${id}:${at.getTime() - NOW.getTime()}`)
    })

    const lockTargetsForUpdate = vi.fn(async (ids: string[]) => {
      events.push(`lock:${ids.join(',')}`)
      return ids
        .map((id) => store.get(id))
        .filter((x): x is TargetRow => x !== undefined)
    })

    const targetsRepo: TargetsRepository = {
      list: async () => [...store.values()],
      get: async (id) => store.get(id) ?? null,
      getMany: async (ids) =>
        ids
          .map((id) => store.get(id))
          .filter((x): x is TargetRow => x !== undefined),
      lockTargetsForUpdate,
      updateIf: async () => false,
      upcoming: async () => [],
      recentPublished: async () => [],
      removeFromQueue: async () => [],
      failedCount: async () => 0,
      withTransaction: async (fn) => {
        events.push('tx:start')
        const res = await fn({
          targets: targetsRepo,
          targetComments: targetCommentsRepo,
        })
        events.push('tx:commit')
        return res
      },
    }

    const targetCommentsRepo = {
      listForTarget: async (id: string) => commentStore.get(id) ?? [],
      listForTargets: async (ids: string[]) => {
        const out: Record<
          string,
          typeof commentStore extends Map<string, infer V> ? V : never
        > = {}
        for (const id of ids) {
          const list = commentStore.get(id)
          if (list) out[id] = list
        }
        return out
      },
      insertMany,
      replacePending: async () => [],
      cancelPending: async () => 0,
      hasPendingOrFailed: async () => false,
      claimAndMark: async () => false,
      maxOrderIndex: async (id: string) => {
        const list = commentStore.get(id) ?? []
        return list.reduce((m, r) => Math.max(m, r.orderIndex), -1)
      },
    }

    const resolveComments = vi.fn(async (_deps, pageId, ctx) => {
      events.push(`resolve:${pageId}:consume=${String(ctx.consume)}`)
      if (pageId === 'page-seq') {
        return {
          comments: [],
          poolItemIds: [],
          warnings: [],
          skippedReason: 'missing_seq' as const,
        }
      }
      return {
        comments: [
          {
            text: `Auto (${ctx.sourceFilename ?? 'none'})`,
            mediaId: MEDIA_IMG_1,
            mediaUrl: `/api/media/${MEDIA_IMG_1}/file`,
          },
        ],
        poolItemIds: [`pool-item-${ctx.sourceFilename ?? 'none'}`],
        warnings: [],
      }
    })

    const consume = vi.fn(async (ids: string[]) => {
      events.push(`consume:${ids.join(',')}`)
    })

    const svc = createTargetsService({
      targets: targetsRepo,
      posts: {
        get: async (postId) => {
          if (postId === 'p-seq-ok')
            return {
              content: '',
              firstComment: null,
              linkUrl: null,
              sourceFilename: '01_demo.mp4',
            }
          if (postId === 'p-failed-prev')
            return {
              content: '',
              firstComment: null,
              linkUrl: null,
              sourceFilename: '02_demo.mp4',
            }
          if (postId === 'p-no-file')
            return {
              content: '',
              firstComment: null,
              linkUrl: null,
              sourceFilename: null,
            }
          return {
            content: '',
            firstComment: null,
            linkUrl: null,
            sourceFilename: 'bad.mp4',
          }
        },
        getMedia: async (ids) =>
          ids.map((id) => ({
            id,
            kind: 'image' as const,
            postId: null,
            deletedAt: null,
          })),
      },
      pages: { list: async () => [] },
      enqueue: async () => {},
      enqueueBackfill,
      rules: { getEffectiveRule: async () => null },
      busyByPage: async () => ({}),
      targetComments: targetCommentsRepo,
      pools: {
        getEffectiveCommentConfig: async (pageId) => ({
          mode:
            pageId === 'page-fn'
              ? 'filename'
              : pageId === 'page-seq'
                ? 'sequential'
                : 'random',
          pool: null,
          commentCount: 1,
          imageMode: null,
          imagePool: null,
          imageCount: null,
          linkedLinkPool: null,
        }),
        getEffectivePool: async () => ({
          id: 'link-pool-1',
          kind: 'link',
          name: 'Links',
          strategy: 'random',
          linkedLinkPoolId: null,
          itemCount: 1,
        }),
        getItemBySeq: async () => null,
        pickManyFromPool: async () => [],
        peekManyFromPool: async () => [
          {
            id: 'link-item-1',
            text: 'https://pool.vn/go',
            mediaId: null,
            mediaPath: null,
            seq: null,
          },
        ],
        consume,
      },
      resolvePageComments: resolveComments,
      now: () => NOW,
      rng: () => 0.99,
    })

    // 1. use_page_config
    const res1 = await svc.backfillComments({
      targetIds: [
        't-ok-1',
        't-ok-2',
        't-queued',
        't-no-fb',
        't-has-posted',
        't-has-legacy',
        't-missing-file',
        't-missing-seq',
        't-missing-target',
      ],
      mode: 'use_page_config',
      onlyIfEmpty: true,
    })

    expect(res1.queued).toBe(2)
    expect(res1.skipped).toBe(7)
    expect(res1.targetIds).toEqual(['t-ok-1', 't-ok-2'])
    expect(res1.skippedReasons).toEqual({
      't-queued': 'not_published',
      't-no-fb': 'missing_fb_post_id',
      't-has-posted': 'already_has_comments',
      't-has-legacy': 'already_has_comments',
      't-missing-file': 'missing_source_filename',
      't-missing-seq': 'missing_seq',
      't-missing-target': 'not_found',
    })

    // Kiểm tra orderIndex nối tiếp (t-ok-1 từ 0, t-ok-2 từ 3 vì maxOrderIndex = 2)
    expect(insertMany).toHaveBeenCalledWith([
      {
        targetId: 't-ok-1',
        orderIndex: 0,
        text: 'Auto (01_demo.mp4)',
        mediaId: MEDIA_IMG_1,
        status: 'pending',
      },
    ])
    expect(insertMany).toHaveBeenCalledWith([
      {
        targetId: 't-ok-2',
        orderIndex: 3,
        text: 'Auto (02_demo.mp4)',
        mediaId: MEDIA_IMG_1,
        status: 'pending',
      },
    ])

    // Kiểm tra resolve chạy với consume: false NGOÀI transaction, lockTargetsForUpdate chạy TRONG tx,
    // và consume + enqueueBackfill chỉ chạy SAU tx:commit
    const txStartIdx = events.indexOf('tx:start')
    const commitIdx = events.indexOf('tx:commit')
    const resolveIdx = events.indexOf('resolve:page-1:consume=false')
    const lockIdx = events.indexOf('lock:t-ok-1,t-ok-2')
    const consumeIdx = events.indexOf(
      'consume:pool-item-01_demo.mp4,pool-item-02_demo.mp4',
    )
    const enq1Idx = events.indexOf('enqueue:t-ok-1:0')
    const enq2Idx = events.indexOf('enqueue:t-ok-2:3000')
    expect(resolveIdx).toBeGreaterThan(-1)
    expect(resolveIdx).toBeLessThan(txStartIdx)
    expect(lockIdx).toBeGreaterThan(txStartIdx)
    expect(lockIdx).toBeLessThan(commitIdx)
    expect(consumeIdx).toBeGreaterThan(commitIdx)
    expect(enq1Idx).toBeGreaterThan(commitIdx)
    expect(enq2Idx).toBeGreaterThan(enq1Idx)

    // 2. manual mode: renderSpintax với {caption} và {link} (escaped \{link\} giữ nguyên) + peek link rồi consume sau commit
    insertMany.mockClear()
    enqueueBackfill.mockClear()
    consume.mockClear()
    const res2 = await svc.backfillComments({
      targetIds: ['t-has-posted'],
      mode: 'manual',
      onlyIfEmpty: false,
      comments: [
        { text: '{Hi|Hello} {caption} - {link}', mediaId: MEDIA_IMG_1 },
        { text: String.raw`Literal \{link\}`, mediaId: null },
      ],
    })
    expect(res2).toEqual({
      queued: 1,
      skipped: 0,
      skippedReasons: {},
      targetIds: ['t-has-posted'],
    })
    expect(consume).toHaveBeenCalledWith(['link-item-1'])
    expect(insertMany).toHaveBeenCalledWith([
      {
        targetId: 't-has-posted',
        orderIndex: 1,
        text: 'Hello xin chào - https://pool.vn/go',
        mediaId: MEDIA_IMG_1,
        status: 'pending',
      },
      {
        targetId: 't-has-posted',
        orderIndex: 2,
        text: 'Literal {link}',
        mediaId: null,
        status: 'pending',
      },
    ])

    // 3. manual validation rỗng -> 400
    expect(
      await code(
        svc.backfillComments({
          targetIds: ['t-ok-1'],
          mode: 'manual',
          comments: [{ text: '   ', mediaId: null }],
        }),
      ),
    ).toBe('400:invalid_input')
  })

  it('backfillComments không consume/enqueue khi target bị skip trong race onlyIfEmpty hoặc transaction lỗi', async () => {
    const store = new Map<string, TargetRow>([
      [
        't-race',
        row('t-race', 'published', {
          postId: 'p1',
          pageId: 'page-1',
          fbPostId: 'fb_race',
        }),
      ],
    ])

    let listCallCount = 0
    let failTx = false
    const consume = vi.fn(async () => {})
    const enqueueBackfill = vi.fn(async () => {})
    const insertMany = vi.fn(async () => {
      if (failTx) throw new Error('tx_db_error')
      return []
    })

    const targetsRepo: TargetsRepository = {
      list: async () => [...store.values()],
      get: async (id) => store.get(id) ?? null,
      getMany: async (ids) =>
        ids
          .map((id) => store.get(id))
          .filter((x): x is TargetRow => x !== undefined),
      lockTargetsForUpdate: async (ids) =>
        ids
          .map((id) => store.get(id))
          .filter((x): x is TargetRow => x !== undefined),
      updateIf: async () => false,
      upcoming: async () => [],
      recentPublished: async () => [],
      removeFromQueue: async () => [],
      failedCount: async () => 0,
      withTransaction: async (fn) =>
        fn({ targets: targetsRepo, targetComments: targetCommentsRepo }),
    }

    const targetCommentsRepo = {
      listForTarget: async () => [] as TargetCommentRow[],
      listForTargets: async (): Promise<Record<string, TargetCommentRow[]>> => {
        listCallCount++
        // Lần 1 (ngoài tx): trống; Lần 2 (sau FOR UPDATE): request khác vừa chèn pending!
        if (listCallCount === 1) return {}
        return {
          't-race': [
            {
              id: 'c-race',
              targetId: 't-race',
              orderIndex: 0,
              text: 'đã có bởi request song song',
              mediaId: null,
              mediaPath: null,
              status: 'pending' as const,
              fbCommentId: null,
              postedAt: null,
              errorCode: null,
              errorMessage: null,
              createdAt: NOW,
              updatedAt: NOW,
            },
          ],
        }
      },
      insertMany,
      replacePending: async () => [],
      cancelPending: async () => 0,
      hasPendingOrFailed: async () => false,
      claimAndMark: async () => false,
      maxOrderIndex: async () => -1,
    }

    const svc = createTargetsService({
      targets: targetsRepo,
      posts: {
        get: async () => ({
          content: '',
          firstComment: null,
          linkUrl: null,
          sourceFilename: '01_demo.mp4',
        }),
      },
      pages: { list: async () => [] },
      enqueue: async () => {},
      enqueueBackfill,
      rules: { getEffectiveRule: async () => null },
      busyByPage: async () => ({}),
      targetComments: targetCommentsRepo,
      pools: {
        getEffectiveCommentConfig: async () => ({
          mode: 'random',
          pool: null,
          commentCount: 1,
          imageMode: null,
          imagePool: null,
          imageCount: null,
          linkedLinkPool: null,
        }),
        getEffectivePool: async () => null,
        getItemBySeq: async () => null,
        pickManyFromPool: async () => [],
        peekManyFromPool: async () => [],
        consume,
      },
      resolvePageComments: async () => ({
        comments: [{ text: 'Auto', mediaId: null, mediaUrl: null }],
        poolItemIds: ['item-race-1'],
        warnings: [],
      }),
      now: () => NOW,
    })

    // 1. Bị skip khi re-check onlyIfEmpty trong tx -> không insert, không consume, không enqueue
    const raceRes = await svc.backfillComments({
      targetIds: ['t-race'],
      mode: 'use_page_config',
      onlyIfEmpty: true,
    })
    expect(raceRes).toEqual({
      queued: 0,
      skipped: 1,
      skippedReasons: { 't-race': 'already_has_comments' },
      targetIds: [],
    })
    expect(insertMany).not.toHaveBeenCalled()
    expect(consume).not.toHaveBeenCalled()
    expect(enqueueBackfill).not.toHaveBeenCalled()

    // 2. Transaction lỗi giữa chừng -> không consume, không enqueue
    listCallCount = 0
    failTx = true
    await expect(
      svc.backfillComments({
        targetIds: ['t-race'],
        mode: 'use_page_config',
        onlyIfEmpty: false,
      }),
    ).rejects.toThrow('tx_db_error')
    expect(consume).not.toHaveBeenCalled()
    expect(enqueueBackfill).not.toHaveBeenCalled()
  })
})
