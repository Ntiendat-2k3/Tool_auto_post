import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CommentStatus, TargetStatus } from '@tap/shared'
import { describe, expect, it, vi } from 'vitest'
import { GraphError } from '../modules/facebook/graph-error'
import type { PostCommentInput } from '../modules/facebook/publishers/post-comment'
import type { TargetCommentRow } from '../modules/posts/target-comments.repository'
import { deliverTargetComments } from './deliver-comments'

const NOW = new Date('2026-12-16T10:00:00Z')
const dir = mkdtempSync(join(tmpdir(), 'dc-'))
const mkFile = (name: string) => {
  const rel = name
  writeFileSync(join(dir, rel), 'img')
  return rel
}

function makeRow(over: Partial<TargetCommentRow> = {}): TargetCommentRow {
  return {
    id: 'c1',
    targetId: 't1',
    orderIndex: 0,
    text: 'hello',
    mediaId: null,
    mediaPath: null,
    status: 'pending',
    fbCommentId: null,
    postedAt: null,
    errorCode: null,
    errorMessage: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  }
}

function setup(opts: {
  rows?: TargetCommentRow[]
  postCommentImpl?: (input: PostCommentInput) => Promise<{ id: string }>
  commentGapMs?: number
}) {
  const rows = (opts.rows ?? []).map((r) => ({ ...r }))
  const warnings: (string | null)[] = []
  let seq = 0
  const postComment = vi.fn(
    async (
      _graph: unknown,
      _objectId: string,
      _token: string,
      input: PostCommentInput,
    ) => {
      if (opts.postCommentImpl) return opts.postCommentImpl(input)
      return { id: `fb_c_${++seq}` }
    },
  )
  const sleep = vi.fn(async () => {})
  const targetComments = {
    listForTarget: vi.fn(async () =>
      [...rows].sort((a, b) => a.orderIndex - b.orderIndex),
    ),
    claimAndMark: vi.fn(
      async (
        commentId: string,
        expectedStatuses: CommentStatus[],
        patch: Partial<TargetCommentRow>,
      ) => {
        const row = rows.find((r) => r.id === commentId)
        if (!row || !expectedStatuses.includes(row.status)) return false
        Object.assign(row, patch)
        return true
      },
    ),
  }
  const targets = {
    update: vi.fn(
      async (
        _id: string,
        _statuses: TargetStatus[],
        patch: { commentWarning?: string | null },
      ) => {
        if ('commentWarning' in patch) {
          warnings.push(patch.commentWarning ?? null)
        }
        return true
      },
    ),
  }
  return {
    rows,
    warnings,
    postComment,
    sleep,
    targetComments,
    targets,
    run: (legacyRenderedComment: string | null = null) =>
      deliverTargetComments(
        {
          graph: {} as never,
          postComment,
          targetComments,
          targets,
          resolveMediaPath: (rel) => join(dir, rel),
          sleep,
          commentGapMs: opts.commentGapMs ?? 1500,
          now: () => NOW,
          log: () => {},
        },
        {
          targetId: 't1',
          pageId: 'p1',
          fbPostId: 'fb_post_1',
          pageToken: 'tok',
          legacyRenderedComment,
        },
      ),
  }
}

describe('deliverTargetComments', () => {
  it('gửi nhiều comment theo thứ tự, nghỉ commentGapMs giữa các tầng và lưu fbCommentId', async () => {
    const imgRel = mkFile(' tầng2.jpg')
    const s = setup({
      rows: [
        makeRow({
          id: 'c2',
          orderIndex: 1,
          text: '',
          mediaId: 'm2',
          mediaPath: imgRel,
        }),
        makeRow({ id: 'c1', orderIndex: 0, text: 'tầng 1' }),
        makeRow({ id: 'c3', orderIndex: 2, text: 'tầng 3' }),
      ],
    })
    const res = await s.run()
    expect(res).toMatchObject({
      posted: 3,
      failed: 0,
      total: 3,
      commentWarning: null,
    })
    expect(s.postComment).toHaveBeenCalledTimes(3)
    expect(s.postComment.mock.calls[0]?.[3]).toBe('tầng 1')
    expect(s.postComment.mock.calls[1]?.[3]).toEqual({
      message: '',
      mediaPath: join(dir, imgRel),
    })
    expect(s.postComment.mock.calls[2]?.[3]).toBe('tầng 3')
    expect(s.sleep).toHaveBeenCalledTimes(2)
    expect(s.sleep).toHaveBeenCalledWith(1500)
    expect(s.rows.find((r) => r.id === 'c1')?.status).toBe('posted')
    expect(s.rows.find((r) => r.id === 'c1')?.fbCommentId).toBe('fb_c_1')
    expect(s.rows.find((r) => r.id === 'c2')?.fbCommentId).toBe('fb_c_2')
    expect(s.warnings).toEqual([])
  })

  it('thiếu file ảnh nhưng còn text: gửi chữ không kèm ảnh và ghi cảnh báo', async () => {
    const s = setup({
      rows: [
        makeRow({
          id: 'c1',
          orderIndex: 0,
          text: 'vẫn còn chữ',
          mediaId: 'm1',
          mediaPath: 'khong-ton-tai.jpg',
        }),
      ],
    })
    const res = await s.run()
    expect(res.posted).toBe(1)
    expect(res.failed).toBe(0)
    expect(s.postComment).toHaveBeenCalledTimes(1)
    expect(s.postComment.mock.calls[0]?.[3]).toBe('vẫn còn chữ')
    expect(s.rows[0]?.status).toBe('posted')
    expect(s.rows[0]?.errorMessage).toContain('ảnh')
    expect(res.commentWarning).toContain('ảnh')
    expect(s.warnings.at(-1)).toContain('ảnh')
  })

  it('thiếu file ảnh và text rỗng (folder_silent): đánh dấu failed, không gọi postComment', async () => {
    const s = setup({
      rows: [
        makeRow({
          id: 'c1',
          orderIndex: 0,
          text: '  ',
          mediaId: 'm1',
          mediaPath: 'missing-silent.jpg',
        }),
      ],
    })
    const res = await s.run()
    expect(res.posted).toBe(0)
    expect(res.failed).toBe(1)
    expect(s.postComment).not.toHaveBeenCalled()
    expect(s.rows[0]?.status).toBe('failed')
    expect(s.rows[0]?.errorCode).toBe('missing_media')
    expect(res.commentWarning).toContain('Đã đăng 0/1 comment; 1 lỗi')
  })

  it('dừng các comment còn lại khi gặp rate_limit / token / permission', async () => {
    let n = 0
    const s = setup({
      rows: [
        makeRow({ id: 'c1', orderIndex: 0, text: 't1' }),
        makeRow({ id: 'c2', orderIndex: 1, text: 't2' }),
        makeRow({ id: 'c3', orderIndex: 2, text: 't3' }),
      ],
      postCommentImpl: async () => {
        n++
        if (n === 2) {
          throw new GraphError('rate_limit', 'Quá giới hạn', {
            code: 613,
            fbMessage: 'Rate limit exceeded',
          })
        }
        return { id: `fb_${n}` }
      },
      commentGapMs: 0,
    })
    const res = await s.run()
    expect(res.posted).toBe(1)
    expect(res.failed).toBe(1)
    expect(res.aborted).toBe(true)
    expect(s.postComment).toHaveBeenCalledTimes(2)
    expect(s.rows.find((r) => r.id === 'c1')?.status).toBe('posted')
    expect(s.rows.find((r) => r.id === 'c2')?.status).toBe('failed')
    expect(s.rows.find((r) => r.id === 'c2')?.errorCode).toBe('613')
    expect(s.rows.find((r) => r.id === 'c3')?.status).toBe('pending')
    expect(res.commentWarning).toBe(
      'Đã đăng 1/3 comment; 1 lỗi: Rate limit exceeded',
    )
  })

  it('không gửi trùng nếu claimAndMark trả false (worker khác đã chiếm)', async () => {
    const s = setup({
      rows: [makeRow({ id: 'c1', orderIndex: 0, text: 't1' })],
      commentGapMs: 0,
    })
    s.targetComments.claimAndMark.mockResolvedValueOnce(false)
    const res = await s.run()
    expect(s.postComment).not.toHaveBeenCalled()
    expect(res.posted).toBe(0)
  })

  it('fallback v1 khi targetComments có 0 dòng và có legacyRenderedComment', async () => {
    const s = setup({ rows: [], commentGapMs: 0 })
    const res = await s.run('comment v1')
    expect(res.posted).toBe(1)
    expect(s.postComment).toHaveBeenCalledWith(
      expect.anything(),
      'fb_post_1',
      'tok',
      'comment v1',
    )
  })

  it('không fallback v1 khi targetComments đã có dòng posted (tránh gửi trùng)', async () => {
    const s = setup({
      rows: [makeRow({ id: 'c1', status: 'posted', text: 'đã đăng' })],
      commentGapMs: 0,
    })
    const res = await s.run('đã đăng')
    expect(s.postComment).not.toHaveBeenCalled()
    expect(res.posted).toBe(0)
  })

  it('retry comment failed thành công thì xóa commentWarning về null', async () => {
    const s = setup({
      rows: [
        makeRow({ id: 'c1', orderIndex: 0, status: 'posted', text: 'ok' }),
        makeRow({
          id: 'c2',
          orderIndex: 1,
          status: 'failed',
          text: 'retry ok',
          errorCode: '1',
          errorMessage: 'tạm lỗi',
        }),
      ],
      commentGapMs: 0,
    })
    const res = await s.run()
    expect(res.posted).toBe(1)
    expect(res.failed).toBe(0)
    expect(res.commentWarning).toBeNull()
    expect(s.warnings).toEqual([null])
  })

  it('lỗi other ở tầng 1 vẫn tiếp tục gửi tầng 2', async () => {
    let n = 0
    const s = setup({
      rows: [
        makeRow({ id: 'c1', orderIndex: 0, text: 't1' }),
        makeRow({ id: 'c2', orderIndex: 1, text: 't2' }),
      ],
      postCommentImpl: async () => {
        n++
        if (n === 1) {
          throw new GraphError('other', 'bad', {
            code: 100,
            fbMessage: 'invalid',
          })
        }
        return { id: 'fb_2' }
      },
      commentGapMs: 0,
    })
    const res = await s.run()
    expect(res.posted).toBe(1)
    expect(res.failed).toBe(1)
    expect(res.aborted).toBe(false)
    expect(s.postComment).toHaveBeenCalledTimes(2)
    expect(s.rows.find((r) => r.id === 'c1')?.status).toBe('failed')
    expect(s.rows.find((r) => r.id === 'c2')?.status).toBe('posted')
    expect(res.commentWarning).toBe('Đã đăng 1/2 comment; 1 lỗi: invalid')
  })
})
