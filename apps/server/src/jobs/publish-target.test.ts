import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PostKind, ScheduleRule, TargetStatus } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { GraphError } from '../modules/facebook/graph-client'
import {
  PublishError,
  type PublishInput,
  scheduleOnFb,
  UnsupportedScheduleError,
} from '../modules/facebook/publishers'
import { fakeGraph } from '../modules/facebook/publishers/fake-graph'
import type {
  PageScheduleRow,
  PublishPatch,
  PublishRepository,
  PublishTarget,
} from '../modules/posts/publish.repository'
import {
  createPublishTargetHandler,
  FB_PUSH_FAILED_NOTE,
  FB_UNSUPPORTED_NOTE,
} from './publish-target'
import { UNKNOWN_OUTCOME_MESSAGE } from './recover-stuck'

const NOW = new Date('2026-12-08T10:00:00Z')
const min = (n: number) => new Date(NOW.getTime() + n * 60_000)

const INTERVAL_6H: ScheduleRule = {
  type: 'interval',
  intervalMinutes: 360,
  firstPostImmediately: false,
  quietHours: false,
}

type Row = PublishTarget & PublishPatch

function setup(
  over: Partial<Row> = {},
  opts: {
    pageStatus?: 'active' | 'disabled' | 'token_invalid'
    last?: Date | null
    /** Lần đăng gần nhất của trang khác. */
    lastElsewhere?: Date | null
    /** Có ⇒ dùng vòng xoay token: danh sách tài khoản theo thứ tự chọn. */
    tokens?: string[]
    globalGapMinutes?: number
    publish?: () => Promise<unknown>
    postComment?: () => Promise<{ id: string }>
    check?: () => Promise<unknown>
    rule?: ScheduleRule | null
    missedPolicy?: 'shift_next_slot' | 'mark_missed'
    /** Target khác của trang (queued/scheduled_on_fb); update theo id. */
    busy?: (Partial<PageScheduleRow> & {
      scheduledAt: Date
      originalScheduledAt: Date
    })[]
    publishMode?: 'tool' | 'facebook'
    scheduleOnFb?: (
      graph: unknown,
      input: PublishInput & { at: Date },
    ) => Promise<unknown>
  } = {},
) {
  const row: Row = {
    id: 't1',
    postId: 'post1',
    pageId: 'p1',
    kind: 'text' as PostKind,
    linkUrl: null,
    scheduledAt: new Date(NOW),
    originalScheduledAt: new Date(NOW),
    status: 'queued' as TargetStatus,
    attempts: 0,
    renderedContent: 'xin chào',
    renderedComment: null,
    note: null,
    fbPostId: null,
    commentDueAt: null,
    ...over,
  }
  const others: PageScheduleRow[] = (opts.busy ?? []).map((b, i) => ({
    id: `o${i}`,
    status: 'queued' as TargetStatus,
    note: null,
    ...b,
  }))
  const targets: PublishRepository = {
    getTarget: async () => ({ ...row }),
    mediaOf: async () => [{ path: 'a/x.jpg', mime: 'image/jpeg' }],
    lastPublishedAt: async () => opts.last ?? null,
    lastPublishedElsewhere: async () => opts.lastElsewhere ?? null,
    scheduleRowsOfPage: async () => [
      { ...row },
      ...others.map((o) => ({ ...o })),
    ],
    update: async (id, statuses, patch, o) => {
      const r = id === row.id ? row : others.find((x) => x.id === id)
      if (!r || !statuses.includes(r.status)) return false
      if (o?.scheduledAtLte && r.scheduledAt > o.scheduledAtLte) return false
      Object.assign(r, patch)
      return true
    },
    failStuck: async () => [],
    dueQueued: async () => [],
    queuedForFbPush: async () => [],
    staleScheduledOnFb: async () => [],
  }
  const graph = { get: vi.fn(), post: vi.fn() } as never
  const publish = vi.fn(
    opts.publish ??
      (async () => ({
        fbPostId: '1_2',
        permalink: 'https://fb/1_2',
        commentObjectId: '1_2',
      })),
  )
  const postComment = vi.fn(opts.postComment ?? (async () => ({ id: 'c1' })))
  const check = vi.fn(opts.check ?? (async () => ({})))
  const enqueue = vi.fn(async () => {})
  const scheduleOnFb = vi.fn(
    opts.scheduleOnFb ??
      (async () => ({ fbPostId: 'P_9', permalink: 'https://fb/P_9' })),
  )
  const fbJobs = {
    dueComment: vi.fn(async () => {}),
    confirm: vi.fn(async () => {}),
  }
  const getPageToken = vi.fn(async () => 'tok')
  const markTokenInvalid = vi.fn(async () => {})
  const tokenLog = { used: [] as string[], invalid: [] as string[] }
  const tokens = opts.tokens
    ? {
        pickToken: async (_pageId: string, exclude?: Set<string>) => {
          const id = (opts.tokens ?? []).find(
            (a) => !exclude?.has(a) && !tokenLog.invalid.includes(a),
          )
          if (!id) throw new Error('Trang chưa có token')
          return { token: `tok-${id}`, accountId: id }
        },
        markUsed: async (_p: string, a: string | null) => {
          if (a) tokenLog.used.push(a)
        },
        markInvalid: async (_p: string, a: string | null) => {
          if (a) tokenLog.invalid.push(a)
        },
      }
    : undefined
  const inFlight = new Set<string>()
  const clock = { t: new Date(NOW) }
  const handler = createPublishTargetHandler({
    targets,
    rules: { getEffectiveRule: async () => opts.rule ?? null },
    pages: {
      getStatus: async () => opts.pageStatus ?? 'active',
      getPublishMode: async () => opts.publishMode ?? 'tool',
      getPageToken,
      check,
      markTokenInvalid,
    },
    tokens,
    settings: {
      getSchedulingParams: async () => ({
        spacingMinMinutes: 3,
        spacingMaxMinutes: 8,
        missedGraceHours: 6,
        missedPolicy: opts.missedPolicy ?? 'shift_next_slot',
        globalGapMinutes: opts.globalGapMinutes ?? 0,
        jitterMinutes: 0,
      }),
    },
    graph,
    publish: publish as never,
    scheduleOnFb: scheduleOnFb as never,
    fbJobs,
    postComment,
    enqueue,
    now: () => new Date(clock.t),
    rng: () => 0.5,
    log: () => {},
    inFlight,
    resolveMediaPath: (p) => `/media/${p}`,
  })
  return {
    row,
    others,
    inFlight,
    targets,
    handler,
    publish,
    postComment,
    check,
    enqueue,
    getPageToken,
    markTokenInvalid,
    tokenLog,
    scheduleOnFb,
    fbJobs,
    clock,
    graph,
  }
}

const pubErr =
  (
    phase: 'prepare' | 'final',
    kind: ConstructorParameters<typeof GraphError>[0],
    extra: ConstructorParameters<typeof GraphError>[2] = {},
  ) =>
  () =>
    Promise.reject(new PublishError(phase, new GraphError(kind, 'boom', extra)))

const tokenErr = () =>
  new PublishError(
    'prepare',
    new GraphError('token', 'Error validating access token', { code: 190 }),
  )
const failFirst = <T>(err: () => Error, ok: T) => {
  let n = 0
  return async () => {
    n++
    if (n === 1) throw err()
    return ok
  }
}

describe('publish-target xoay vòng token', () => {
  it('token đầu lỗi ⇒ đăng bằng token kế tiếp trong cùng lần chạy', async () => {
    const s = setup(
      {},
      {
        tokens: ['a', 'b'],
        publish: failFirst(tokenErr, {
          fbPostId: '1_2',
          permalink: 'https://fb/1_2',
          commentObjectId: '1_2',
        }),
      },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('published')
    expect(s.row.attempts).toBe(1)
    expect(s.tokenLog.invalid).toEqual(['a'])
    expect(s.tokenLog.used).toEqual(['b'])
    expect(s.row.publishedByAccountId).toBe('b')
  })

  it('mọi token lỗi ⇒ failed và trang token_invalid', async () => {
    const s = setup(
      {},
      {
        tokens: ['a', 'b'],
        publish: async () => {
          throw tokenErr()
        },
      },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('failed')
    expect(s.row.errorMessage).toBe('Token trang hỏng, hãy nhập lại')
    expect(s.tokenLog.invalid).toEqual(['a', 'b'])
    expect(s.markTokenInvalid).toHaveBeenCalledWith('p1')
  })

  it('lỗi quyền ở mọi token ⇒ chỉ bài failed, không đánh token hỏng, không khoá trang', async () => {
    const s = setup(
      {},
      {
        tokens: ['a', 'b'],
        publish: async () => {
          throw new PublishError(
            'prepare',
            new GraphError('permission', 'not allowed', {
              code: 200,
              fbMessage: 'Trang không được đăng Reels',
            }),
          )
        },
      },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('failed')
    expect(s.row.errorMessage).toBe('Thiếu quyền: Trang không được đăng Reels')
    expect(s.tokenLog.invalid).toEqual([])
    expect(s.markTokenInvalid).not.toHaveBeenCalled()
  })

  it('đăng thành công ghi markUsed đúng tài khoản', async () => {
    const s = setup({}, { tokens: ['a'] })
    await s.handler('t1')
    expect(s.tokenLog.used).toEqual(['a'])
    expect(s.row.publishedByAccountId).toBe('a')
  })

  it('đẩy lịch Facebook: token lỗi ⇒ token khác, ghi publishedByAccountId', async () => {
    const s = setup(
      { scheduledAt: min(60), originalScheduledAt: min(60) },
      {
        publishMode: 'facebook',
        tokens: ['a', 'b'],
        scheduleOnFb: failFirst(tokenErr, {
          fbPostId: 'P_9',
          permalink: 'https://fb/P_9',
        }),
      },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('scheduled_on_fb')
    expect(s.row.publishedByAccountId).toBe('b')
    expect(s.tokenLog.used).toEqual(['b'])
  })
})

describe('publish-target handler', () => {
  it('thành công kèm comment', async () => {
    const s = setup({ renderedComment: 'bình luận' })
    await s.handler('t1')
    expect(s.row.status).toBe('published')
    expect(s.row.fbPostId).toBe('1_2')
    expect(s.row.permalink).toBe('https://fb/1_2')
    expect(s.row.publishedAt).toEqual(NOW)
    expect(s.postComment).toHaveBeenCalledWith(
      expect.anything(),
      '1_2',
      'tok',
      'bình luận',
    )
    expect(
      (s.publish.mock.calls[0] as unknown[] | undefined)?.[1],
    ).toMatchObject({
      pageId: 'p1',
      pageToken: 'tok',
      media: [{ path: '/media/a/x.jpg', mime: 'image/jpeg' }],
    })
  })

  it('comment lỗi vẫn published, ghi comment_warning', async () => {
    const s = setup(
      { renderedComment: 'bình luận' },
      {
        postComment: () =>
          Promise.reject(new GraphError('other', 'x', { fbMessage: 'cấm' })),
      },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('published')
    expect(s.row.commentWarning).toContain('cấm')
    expect(s.check).not.toHaveBeenCalled()
  })

  it('job trùng khi đã published không gọi publish', async () => {
    const s = setup({ status: 'published' })
    await s.handler('t1')
    expect(s.publish).not.toHaveBeenCalled()
  })

  it('job cũ khi scheduled_at đã dời ra sau không gọi publish', async () => {
    const s = setup({ scheduledAt: min(10) })
    await s.handler('t1')
    expect(s.publish).not.toHaveBeenCalled()
    expect(s.row.status).toBe('queued')
  })

  it('không xử lý hai lần nếu bị chiếm giữa chừng (bước 5)', async () => {
    const s = setup()
    const first = s.handler('t1')
    await first
    await s.handler('t1')
    expect(s.publish).toHaveBeenCalledTimes(1)
  })

  it('chiếm target thất bại nếu scheduled_at bị dời giữa bước 1 và 5', async () => {
    const s = setup()
    // giả lập: sau khi handler đọc (bước 1) thì lịch bị dời ra sau
    const get = s.targets.getTarget
    s.targets.getTarget = async (id) => {
      const r = await get(id)
      s.row.scheduledAt = min(20)
      return r
    }
    await s.handler('t1')
    expect(s.publish).not.toHaveBeenCalled()
    expect(s.row.status).toBe('queued')
  })

  it('id nằm trong inFlight trong lúc đăng và được gỡ sau đó', async () => {
    let during = false
    const s = setup(
      {},
      {
        publish: async () => {
          during = s.inFlight.has('t1')
          return { fbPostId: '1', permalink: null, commentObjectId: '1' }
        },
      },
    )
    await s.handler('t1')
    expect(during).toBe(true)
    expect(s.inFlight.size).toBe(0)
  })

  it('trễ 7 giờ thì missed', async () => {
    const s = setup({ originalScheduledAt: min(-7 * 60) })
    await s.handler('t1')
    expect(s.row.status).toBe('missed')
    expect(s.publish).not.toHaveBeenCalled()
  })

  it('trễ 7 giờ, shift_next_slot, interval 6 giờ thì dời khung, giữ original', async () => {
    const s = setup(
      { originalScheduledAt: min(-7 * 60), scheduledAt: min(-7 * 60) },
      { rule: INTERVAL_6H },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('queued')
    expect(s.row.scheduledAt).toEqual(NOW)
    expect(s.row.originalScheduledAt).toEqual(min(-7 * 60))
    expect(s.row.note).toBe('shifted:1')
    expect(s.enqueue).toHaveBeenCalledWith('t1', NOW)
    expect(s.publish).not.toHaveBeenCalled()
  })

  it('ba target cùng quá hạn chạy theo thứ tự cũ thì ra ba khung khác nhau', async () => {
    const rows = [-9, -8, -7].map((h, i) => ({
      id: `t${i}`,
      original: min(h * 60),
      at: min(h * 60),
    }))
    for (const r of rows) {
      const busy = rows
        .filter((o) => o.id !== r.id)
        .map((o) => ({ scheduledAt: o.at, originalScheduledAt: o.original }))
      const s = setup(
        { id: r.id, originalScheduledAt: r.original, scheduledAt: r.at },
        { rule: INTERVAL_6H, busy },
      )
      await s.handler(r.id)
      r.at = s.row.scheduledAt
    }
    const times = rows.map((r) => r.at)
    expect(times.map((d) => d.getTime())).toEqual([
      NOW.getTime(),
      min(6 * 60).getTime(),
      min(12 * 60).getTime(),
    ])
  })

  it('hai bài quá hạn, job bài sau chạy trước: dời cả hai theo thứ tự giờ gốc', async () => {
    // A gốc 20:00 VN, B gốc 22:00 VN hôm trước; job của B chạy trước.
    const a = new Date('2026-12-07T13:00:00Z')
    const b = new Date('2026-12-07T15:00:00Z')
    const s = setup(
      { id: 'B', originalScheduledAt: b, scheduledAt: b },
      {
        rule: INTERVAL_6H,
        busy: [{ id: 'A', originalScheduledAt: a, scheduledAt: a }],
      },
    )
    await s.handler('B')
    expect(s.others[0]?.scheduledAt).toEqual(NOW)
    expect(s.others[0]?.note).toBe('shifted:1')
    expect(s.row.scheduledAt).toEqual(min(6 * 60))
    expect(s.row.note).toBe('shifted:1')
    expect(s.enqueue.mock.calls).toEqual([
      ['A', NOW],
      ['B', min(6 * 60)],
    ])
  })

  it('khung kế tiếp rơi vào ban đêm và có quietHours thì dời sang 06:00', async () => {
    // 10:00Z = 17:00 VN; bài khác lúc 20:00 VN + 6 giờ = 02:00 ⇒ 06:00 VN = 23:00Z
    const s = setup(
      { originalScheduledAt: min(-7 * 60), scheduledAt: min(-7 * 60) },
      {
        rule: { ...INTERVAL_6H, quietHours: true },
        busy: [{ scheduledAt: min(3 * 60), originalScheduledAt: min(-8 * 60) }],
      },
    )
    await s.handler('t1')
    expect(s.row.scheduledAt).toEqual(new Date('2026-12-08T23:00:00Z'))
  })

  it('có bài khác hẹn 3 ngày sau thì bài quá hạn vẫn dời về khung trống gần, không xếp sau bài đó', async () => {
    const s = setup(
      { originalScheduledAt: min(-7 * 60), scheduledAt: min(-7 * 60) },
      {
        rule: INTERVAL_6H,
        busy: [
          {
            scheduledAt: min(3 * 24 * 60),
            originalScheduledAt: min(3 * 24 * 60),
          },
        ],
      },
    )
    await s.handler('t1')
    expect(s.row.scheduledAt).toEqual(NOW)
  })

  it('mark_missed thì missed, không dời', async () => {
    const s = setup(
      { originalScheduledAt: min(-7 * 60) },
      { rule: INTERVAL_6H, missedPolicy: 'mark_missed' },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('missed')
    expect(s.enqueue).not.toHaveBeenCalled()
  })

  it('đã dời 3 lần mà vẫn trễ thì missed', async () => {
    const s = setup(
      {
        originalScheduledAt: min(-30 * 60),
        scheduledAt: min(-7 * 60),
        note: 'shifted:3',
      },
      { rule: INTERVAL_6H },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('missed')
    expect(s.enqueue).not.toHaveBeenCalled()
  })

  it('trang disabled thì failed, không gọi graph', async () => {
    const s = setup({}, { pageStatus: 'disabled' })
    await s.handler('t1')
    expect(s.row.status).toBe('failed')
    expect(s.row.errorMessage).toBe('Trang đang tắt')
    expect(s.publish).not.toHaveBeenCalled()
    expect(s.getPageToken).not.toHaveBeenCalled()
  })

  it('trang token_invalid thì failed với message token', async () => {
    const s = setup({}, { pageStatus: 'token_invalid' })
    await s.handler('t1')
    expect(s.row.errorMessage).toBe('Token trang hỏng, hãy nhập lại')
    expect(s.publish).not.toHaveBeenCalled()
  })

  it('vừa đăng trang này 1 phút trước thì dời giờ, giữ original', async () => {
    const s = setup({}, { last: min(-1) })
    await s.handler('t1')
    // rng 0.5 => gap 5.5 phút sau lần cuối
    const expected = new Date(min(-1).getTime() + 5.5 * 60_000)
    expect(s.row.scheduledAt).toEqual(expected)
    expect(s.row.originalScheduledAt).toEqual(NOW)
    expect(s.row.status).toBe('queued')
    expect(s.enqueue).toHaveBeenCalledWith('t1', expected)
    expect(s.publish).not.toHaveBeenCalled()
  })

  it('trang khác vừa đăng 1 phút trước ⇒ dời bài, không đăng', async () => {
    const s = setup({}, { lastElsewhere: min(-1), globalGapMinutes: 4 })
    await s.handler('t1')
    expect(s.publish).not.toHaveBeenCalled()
    expect(s.row.status).toBe('queued')
    // rng 0.5 ⇒ dời 4 + 2 = 6 phút
    expect(s.enqueue).toHaveBeenCalledWith('t1', min(6))
  })

  it('final + network thì failed đúng message, không enqueue', async () => {
    const s = setup({}, { publish: pubErr('final', 'network') })
    await s.handler('t1')
    expect(s.row.status).toBe('failed')
    expect(s.row.errorMessage).toBe(
      'Không rõ đã đăng hay chưa, hãy kiểm tra trên trang',
    )
    expect(s.row.errorCode).toBe('unknown_outcome')
    expect(s.row.attempts).toBe(1)
    expect(s.enqueue).not.toHaveBeenCalled()
  })

  it('nội dung sửa giữa lúc đọc và lúc chiếm thì đăng bản đã sửa', async () => {
    const s = setup({ renderedComment: 'cũ' })
    s.targets.lastPublishedAt = async () => {
      s.row.renderedContent = 'đã sửa'
      s.row.renderedComment = 'bl mới'
      return null
    }
    await s.handler('t1')
    expect(
      (s.publish.mock.calls[0] as unknown[] | undefined)?.[1],
    ).toMatchObject({ content: 'đã sửa' })
    expect(s.postComment).toHaveBeenCalledWith(
      expect.anything(),
      '1_2',
      'tok',
      'bl mới',
    )
  })

  it('prepare + server: retry sau 1, 5, 15 phút; lần 4 thì failed', async () => {
    const s = setup({}, { publish: pubErr('prepare', 'server', { code: 500 }) })
    for (const m of [1, 5, 15]) {
      await s.handler('t1')
      expect(s.row.status).toBe('queued')
      expect(s.row.scheduledAt).toEqual(min(m))
      expect(s.enqueue).toHaveBeenLastCalledWith('t1', min(m))
      s.row.scheduledAt = new Date(NOW) // đến hạn
    }
    await s.handler('t1')
    expect(s.row.status).toBe('failed')
    expect(s.row.attempts).toBe(4)
    expect(s.row.errorCode).toBe('500')
    expect(s.row.errorMessage).toBe('boom')
    expect(s.enqueue).toHaveBeenCalledTimes(3)
  })

  it('rate_limit ở final thì retry', async () => {
    const s = setup({}, { publish: pubErr('final', 'rate_limit') })
    await s.handler('t1')
    expect(s.row.status).toBe('queued')
    expect(s.row.scheduledAt).toEqual(min(1))
    expect(s.enqueue).toHaveBeenCalledTimes(1)
  })

  it('kind other thì failed ngay', async () => {
    const s = setup({}, { publish: pubErr('prepare', 'other', { code: 100 }) })
    await s.handler('t1')
    expect(s.row.status).toBe('failed')
    expect(s.row.errorCode).toBe('100')
    expect(s.enqueue).not.toHaveBeenCalled()
  })

  it('token thì gọi check và failed', async () => {
    const s = setup({}, { publish: pubErr('prepare', 'token') })
    await s.handler('t1')
    expect(s.check).toHaveBeenCalledWith('p1')
    expect(s.row.status).toBe('failed')
    expect(s.row.errorMessage).toBe('Token trang hỏng, hãy nhập lại')
  })

  it('token và check cũng ném lỗi thì target vẫn failed', async () => {
    const s = setup(
      {},
      {
        publish: pubErr('prepare', 'token'),
        check: () => Promise.reject(new Error('mạng')),
      },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('failed')
  })

  it('permission thì failed, không gọi check', async () => {
    const s = setup(
      {},
      {
        publish: pubErr('final', 'permission', {
          fbMessage: 'thiếu pages_manage_posts',
        }),
      },
    )
    await s.handler('t1')
    expect(s.row.errorMessage).toBe('Thiếu quyền: thiếu pages_manage_posts')
    expect(s.check).not.toHaveBeenCalled()
  })

  it('lỗi ghi DB sau khi đăng thành công không dẫn tới retry', async () => {
    const s = setup()
    const orig = s.row
    // ghi published thất bại: handler ném lỗi, nhưng không enqueue lại
    const failing = createPublishTargetHandler({
      targets: {
        getTarget: async () => ({ ...orig }),
        mediaOf: async () => [],
        lastPublishedAt: async () => null,
        lastPublishedElsewhere: async () => null,
        scheduleRowsOfPage: async () => [],
        update: async (_i, _s, patch) => {
          if (patch.status === 'published') throw new Error('db')
          return true
        },
        failStuck: async () => [],
        dueQueued: async () => [],
        queuedForFbPush: async () => [],
        staleScheduledOnFb: async () => [],
      },
      rules: { getEffectiveRule: async () => null },
      pages: {
        getStatus: async () => 'active',
        getPublishMode: async () => 'tool',
        getPageToken: async () => 't',
        check: async () => ({}),
      },
      settings: {
        getSchedulingParams: async () => ({
          spacingMinMinutes: 3,
          spacingMaxMinutes: 8,
          missedGraceHours: 6,
          missedPolicy: 'shift_next_slot' as const,
          globalGapMinutes: 0,
        }),
      },
      graph: {} as never,
      publish: s.publish as never,
      scheduleOnFb: s.scheduleOnFb as never,
      fbJobs: s.fbJobs,
      postComment: s.postComment,
      enqueue: s.enqueue,
      now: () => new Date(NOW),
      rng: () => 0.5,
      log: () => {},
      resolveMediaPath: (p) => p,
    })
    await expect(failing('t1')).rejects.toThrow('db')
    expect(s.publish).toHaveBeenCalledTimes(1)
    expect(s.enqueue).not.toHaveBeenCalled()
  })
})

describe('publish-target handler — trang chế độ facebook', () => {
  it('target cách 2 giờ: đẩy lịch lên feed, scheduled_on_fb, job comment +2 phút và xác nhận +5 phút', async () => {
    const fake = fakeGraph((c) => (c.method === 'post' ? { id: 'P_9' } : {}))
    const s = setup(
      { scheduledAt: min(120), renderedComment: 'bình luận' },
      {
        publishMode: 'facebook',
        scheduleOnFb: (_g, input) =>
          scheduleOnFb(fake.graph, input, { now: () => NOW.getTime() }),
      },
    )
    await s.handler('t1')
    const feed = fake.calls.filter((c) => c.method === 'post')
    expect(feed).toHaveLength(1)
    expect(feed[0]).toMatchObject({
      path: '/p1/feed',
      body: {
        message: 'xin chào',
        published: 'false',
        scheduled_publish_time: String(min(120).getTime() / 1000),
      },
    })
    expect(s.row.status).toBe('scheduled_on_fb')
    expect(s.row.fbPostId).toBe('P_9')
    expect(s.row.fbScheduledAt).toEqual(NOW)
    expect(s.row.commentDueAt).toEqual(min(122))
    expect(s.fbJobs.dueComment).toHaveBeenCalledWith('t1', min(122))
    expect(s.fbJobs.confirm).toHaveBeenCalledWith('t1', min(125))
    expect(s.publish).not.toHaveBeenCalled()
  })

  it('target cách 5 phút: không đẩy lịch, đăng theo kiểu tool lúc đến giờ', async () => {
    const s = setup({ scheduledAt: min(5) }, { publishMode: 'facebook' })
    await s.handler('t1')
    expect(s.scheduleOnFb).not.toHaveBeenCalled()
    expect(s.row.status).toBe('queued')
    s.clock.t = min(5)
    await s.handler('t1')
    expect(s.publish).toHaveBeenCalledTimes(1)
    expect(s.row.status).toBe('published')
  })

  it('target cách 40 ngày: giữ queued, không gọi graph', async () => {
    const s = setup(
      { scheduledAt: min(40 * 24 * 60) },
      { publishMode: 'facebook' },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('queued')
    expect(s.scheduleOnFb).not.toHaveBeenCalled()
    expect(s.getPageToken).not.toHaveBeenCalled()
  })

  it('loại bài không hẹn được: note fb_schedule_unsupported, về queued, không gọi graph', async () => {
    const s = setup(
      { scheduledAt: min(120), kind: 'reel' },
      {
        publishMode: 'facebook',
        scheduleOnFb: () =>
          Promise.reject(new UnsupportedScheduleError('reel')),
      },
    )
    await s.handler('t1')
    expect(s.row.note).toBe(FB_UNSUPPORTED_NOTE)
    expect(s.row.status).toBe('queued')
    expect(s.publish).not.toHaveBeenCalled()
    expect(s.enqueue).not.toHaveBeenCalled()
  })

  it('Facebook từ chối giờ hẹn: về queued (đăng kiểu tool), không failed', async () => {
    const fake = fakeGraph(() => {
      throw new GraphError('other', 'bad', {
        code: 100,
        fbMessage: 'The specified scheduled publish time is invalid.',
      })
    })
    const s = setup(
      { scheduledAt: min(120) },
      {
        publishMode: 'facebook',
        scheduleOnFb: (_g, input) =>
          scheduleOnFb(fake.graph, input, { now: () => NOW.getTime() }),
      },
    )
    await s.handler('t1')
    expect(fake.calls).toHaveLength(1)
    expect(s.row.status).toBe('queued')
    expect(s.row.errorCode).toBeUndefined()
    expect(s.enqueue).not.toHaveBeenCalled()
  })

  it('đẩy lịch sớm bị lỗi thường: về queued có ghi chú, không tính lượt, không failed', async () => {
    const s = setup(
      { scheduledAt: min(120) },
      { publishMode: 'facebook', scheduleOnFb: pubErr('final', 'other') },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('queued')
    expect(s.row.attempts).toBe(0)
    expect(s.row.note).toBe(FB_PUSH_FAILED_NOTE)
    expect(s.row.errorCode).toBeUndefined()
  })

  it('lỗi mạng khi đẩy lịch: failed với message mơ hồ chuẩn, không enqueue', async () => {
    const s = setup(
      { scheduledAt: min(120) },
      { publishMode: 'facebook', scheduleOnFb: pubErr('final', 'network') },
    )
    await s.handler('t1')
    expect(s.row.status).toBe('failed')
    expect(s.row.errorMessage).toBe(UNKNOWN_OUTCOME_MESSAGE)
    expect(s.enqueue).not.toHaveBeenCalled()
    expect(s.fbJobs.confirm).not.toHaveBeenCalled()
  })
})

describe('publish-target handler — nhiều comment & ảnh comment', () => {
  it('tool mode: renderedComment=null nhưng có comment ảnh chờ thì vẫn gọi postComment', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'pt-c-'))
    const imgFile = 'a.jpg'
    writeFileSync(join(tmp, imgFile), 'img')
    const fakeRows = [
      {
        id: 'c1',
        targetId: 't1',
        orderIndex: 0,
        text: '',
        mediaId: 'm1',
        mediaPath: imgFile,
        status: 'pending' as const,
        fbCommentId: null,
        postedAt: null,
        errorCode: null,
        errorMessage: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]
    const postComment = vi.fn(async () => ({ id: 'fb_c1' }))
    const handler = createPublishTargetHandler({
      targets: {
        getTarget: async () => ({
          id: 't1',
          postId: 'post1',
          pageId: 'p1',
          kind: 'text',
          linkUrl: null,
          scheduledAt: new Date(NOW),
          originalScheduledAt: new Date(NOW),
          status: 'queued',
          attempts: 0,
          renderedContent: 'nội dung',
          renderedComment: null,
          note: null,
          fbPostId: null,
          commentDueAt: null,
        }),
        mediaOf: async () => [],
        lastPublishedAt: async () => null,
        lastPublishedElsewhere: async () => null,
        scheduleRowsOfPage: async () => [],
        update: async () => true,
        failStuck: async () => [],
        dueQueued: async () => [],
        queuedForFbPush: async () => [],
        staleScheduledOnFb: async () => [],
      },
      targetComments: {
        listForTarget: async () => fakeRows,
        claimAndMark: async (_id, expected, patch) => {
          const item = fakeRows[0]
          if (!item || !expected.includes(item.status)) return false
          Object.assign(item, patch)
          return true
        },
        hasPendingOrFailed: async () => true,
      },
      rules: { getEffectiveRule: async () => null },
      pages: {
        getStatus: async () => 'active',
        getPublishMode: async () => 'tool',
        getPageToken: async () => 'tok',
        check: async () => ({}),
      },
      settings: {
        getSchedulingParams: async () => ({
          spacingMinMinutes: 3,
          spacingMaxMinutes: 8,
          missedGraceHours: 6,
          missedPolicy: 'shift_next_slot',
          globalGapMinutes: 0,
        }),
      },
      graph: {} as never,
      publish: (async () => ({
        fbPostId: '1_2',
        permalink: null,
        commentObjectId: '1_2',
      })) as never,
      scheduleOnFb: vi.fn() as never,
      fbJobs: { dueComment: vi.fn(), confirm: vi.fn() },
      postComment,
      enqueue: vi.fn(async () => {}),
      now: () => new Date(NOW),
      rng: () => 0.5,
      log: () => {},
      resolveMediaPath: (p) => join(tmp, p),
      commentGapMs: 0,
    })

    await handler('t1')
    expect(postComment).toHaveBeenCalledWith(expect.anything(), '1_2', 'tok', {
      message: '',
      mediaPath: join(tmp, imgFile),
    })
    expect(fakeRows[0]?.status).toBe('posted')
    expect(fakeRows[0]?.fbCommentId).toBe('fb_c1')
  })

  it('facebook mode: renderedComment=null nhưng hasPendingOrFailed=true vẫn đặt commentDueAt và gọi dueComment', async () => {
    const dueComment = vi.fn(async () => {})
    const confirm = vi.fn(async () => {})
    let savedDueAt: Date | null = null
    const handler = createPublishTargetHandler({
      targets: {
        getTarget: async () => ({
          id: 't1',
          postId: 'post1',
          pageId: 'p1',
          kind: 'text',
          linkUrl: null,
          scheduledAt: min(120),
          originalScheduledAt: min(120),
          status: 'queued',
          attempts: 0,
          renderedContent: 'nội dung',
          renderedComment: null,
          note: null,
          fbPostId: null,
          commentDueAt: null,
        }),
        mediaOf: async () => [],
        lastPublishedAt: async () => null,
        lastPublishedElsewhere: async () => null,
        scheduleRowsOfPage: async () => [],
        update: async (_id, _s, patch) => {
          if ('commentDueAt' in patch) savedDueAt = patch.commentDueAt ?? null
          return true
        },
        failStuck: async () => [],
        dueQueued: async () => [],
        queuedForFbPush: async () => [],
        staleScheduledOnFb: async () => [],
      },
      targetComments: {
        listForTarget: async () => [],
        claimAndMark: async () => false,
        hasPendingOrFailed: async () => true,
      },
      rules: { getEffectiveRule: async () => null },
      pages: {
        getStatus: async () => 'active',
        getPublishMode: async () => 'facebook',
        getPageToken: async () => 'tok',
        check: async () => ({}),
      },
      settings: {
        getSchedulingParams: async () => ({
          spacingMinMinutes: 3,
          spacingMaxMinutes: 8,
          missedGraceHours: 6,
          missedPolicy: 'shift_next_slot',
          globalGapMinutes: 0,
        }),
      },
      graph: {} as never,
      publish: vi.fn() as never,
      scheduleOnFb: (async () => ({
        fbPostId: 'P_9',
        permalink: null,
      })) as never,
      fbJobs: { dueComment, confirm },
      postComment: vi.fn(async () => ({ id: 'c' })),
      enqueue: vi.fn(async () => {}),
      now: () => new Date(NOW),
      rng: () => 0.5,
      log: () => {},
      resolveMediaPath: (p) => `/media/${p}`,
    })

    await handler('t1')
    expect(savedDueAt).toEqual(min(122))
    expect(dueComment).toHaveBeenCalledWith('t1', min(122))
  })
})
