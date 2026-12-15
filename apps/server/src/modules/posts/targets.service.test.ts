import type { PageDto, TargetStatus } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { HttpError } from '../../lib/http-error'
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
          groupId: null,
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
    })
  })

  it('dashboard gom số liệu và trang token_invalid', async () => {
    const bad: PageDto = {
      id: 'x',
      name: 'X',
      pictureUrl: null,
      status: 'token_invalid',
      publishMode: 'tool',
      groupId: null,
      rule: null,
    }
    const { svc } = setup([], [bad])
    const d = await svc.dashboard()
    expect(d.failedCount).toBe(2)
    expect(d.invalidPages).toEqual([bad])
  })
})
