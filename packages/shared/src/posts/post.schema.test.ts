import { describe, expect, it } from 'vitest'
import { COMMENT_STATUSES } from './post.enums'
import {
  backfillCommentsBody,
  commentDraftItemSchema,
  plannedTargetSchema,
  postDraftSchema,
  targetCommentDto,
  targetDto,
  updateTargetSchema,
} from './post.schema'

const base = {
  content: 'xin chào',
  mediaIds: [] as string[],
  pageIds: ['p1'],
  schedule: { mode: 'now' as const },
}

describe('postDraftSchema', () => {
  it('mỗi bài chỉ đăng lên một trang: 2 trang thì fail', () => {
    expect(
      postDraftSchema.safeParse({
        ...base,
        kind: 'text',
        pageIds: ['p1', 'p2'],
      }).success,
    ).toBe(false)
  })
  it('link thiếu linkUrl vẫn hợp lệ (lấy từ kho, service kiểm sau)', () => {
    expect(postDraftSchema.safeParse({ ...base, kind: 'link' }).success).toBe(
      true,
    )
  })
  it('photos 11 media thì fail', () => {
    const mediaIds = Array.from({ length: 11 }, (_, i) => `m${i}`)
    expect(
      postDraftSchema.safeParse({ ...base, kind: 'photos', mediaIds }).success,
    ).toBe(false)
  })
  it('reel 1 media thì ok', () => {
    expect(
      postDraftSchema.safeParse({ ...base, kind: 'reel', mediaIds: ['m1'] })
        .success,
    ).toBe(true)
  })
  it('text rỗng vẫn hợp lệ (lấy từ kho, service kiểm sau)', () => {
    expect(
      postDraftSchema.safeParse({ ...base, kind: 'text', content: '' }).success,
    ).toBe(true)
  })
})

describe('giới hạn độ dài sau khi render', () => {
  const target = {
    pageId: 'p1',
    scheduledAt: '2026-12-08T10:00:00Z',
    renderedComment: null,
  }
  it('plannedTarget 63207 ký tự thì fail, 63206 thì ok', () => {
    expect(
      plannedTargetSchema.safeParse({
        ...target,
        renderedContent: 'a'.repeat(63207),
      }).success,
    ).toBe(false)
    expect(
      plannedTargetSchema.safeParse({
        ...target,
        renderedContent: 'a'.repeat(63206),
      }).success,
    ).toBe(true)
  })
  it('updateTarget 63207 ký tự thì fail', () => {
    expect(
      updateTargetSchema.safeParse({ renderedContent: 'a'.repeat(63207) })
        .success,
    ).toBe(false)
  })
})

const UUID_1 = '11111111-1111-4111-8111-111111111111'

describe('multi-comments & backfill schemas', () => {
  it('xuất COMMENT_STATUSES đầy đủ', () => {
    expect(COMMENT_STATUSES).toEqual([
      'pending',
      'posted',
      'failed',
      'cancelled',
    ])
  })

  it('commentDraftItemSchema kiểm tra giới hạn 8000 ký tự và UUID mediaId', () => {
    expect(
      commentDraftItemSchema.safeParse({ text: 'Hay quá', mediaId: null })
        .success,
    ).toBe(true)
    expect(
      commentDraftItemSchema.safeParse({ text: '', mediaId: UUID_1 }).success,
    ).toBe(true)
    expect(
      commentDraftItemSchema.safeParse({ text: 'a'.repeat(8001) }).success,
    ).toBe(false)
    expect(
      commentDraftItemSchema.safeParse({ text: 'ok', mediaId: 'not-uuid' })
        .success,
    ).toBe(false)
  })

  it('postDraftSchema, plannedTargetSchema, targetDto, updateTargetSchema hỗ trợ comments nhiều tầng', () => {
    const comments20 = Array.from({ length: 20 }, (_, i) => ({
      text: `Bình luận ${i + 1}`,
    }))
    expect(
      postDraftSchema.safeParse({
        ...base,
        kind: 'text',
        firstComment: null,
        comments: comments20,
      }).success,
    ).toBe(true)
    expect(
      postDraftSchema.safeParse({
        ...base,
        kind: 'text',
        comments: [...comments20, { text: 'Bình luận 21' }],
      }).success,
    ).toBe(false)

    expect(
      plannedTargetSchema.safeParse({
        pageId: 'p1',
        scheduledAt: '2026-12-08T10:00:00Z',
        renderedContent: 'Nội dung',
        renderedComment: 'Tầng 1',
        renderedComments: [
          {
            text: 'Tầng 1',
            mediaId: UUID_1,
            mediaUrl: `/api/media/${UUID_1}/file`,
          },
          { text: '', mediaId: UUID_1, mediaUrl: null },
        ],
      }).success,
    ).toBe(true)

    const sampleComment = {
      id: 'c1',
      targetId: 't1',
      orderIndex: 0,
      text: 'Tầng 1',
      mediaId: UUID_1,
      mediaUrl: `/api/media/${UUID_1}/file`,
      status: 'posted',
      fbCommentId: 'fb_123',
      postedAt: '2026-12-08T10:05:00Z',
      errorCode: null,
      errorMessage: null,
    }
    expect(targetCommentDto.safeParse(sampleComment).success).toBe(true)
    expect(
      targetDto.safeParse({
        id: 't1',
        postId: 'post1',
        pageId: 'p1',
        pageName: 'Page 1',
        kind: 'text',
        scheduledAt: '2026-12-08T10:00:00Z',
        originalScheduledAt: '2026-12-08T10:00:00Z',
        status: 'published',
        attempts: 1,
        renderedContent: 'Nội dung',
        renderedComment: 'Tầng 1',
        fbPostId: 'fb_p1',
        permalink: null,
        errorCode: null,
        errorMessage: null,
        commentWarning: null,
        publishedAt: '2026-12-08T10:00:00Z',
        note: null,
        comments: [sampleComment],
      }).success,
    ).toBe(true)

    expect(
      updateTargetSchema.safeParse({
        comments: [{ text: 'Sửa tầng 1', mediaId: null }],
      }).success,
    ).toBe(true)
  })

  it('backfillCommentsBody kiểm tra targetIds, mặc định mode/onlyIfEmpty và bắt buộc comments hợp lệ khi mode = manual', () => {
    expect(backfillCommentsBody.parse({ targetIds: ['t1'] })).toEqual({
      targetIds: ['t1'],
      mode: 'use_page_config',
      onlyIfEmpty: true,
    })

    expect(backfillCommentsBody.safeParse({ targetIds: [] }).success).toBe(
      false,
    )
    expect(
      backfillCommentsBody.safeParse({
        targetIds: Array.from({ length: 201 }, (_, i) => `t${i}`),
      }).success,
    ).toBe(false)

    // mode === 'manual' nhưng thiếu hoặc rỗng comments -> fail
    expect(
      backfillCommentsBody.safeParse({
        targetIds: ['t1'],
        mode: 'manual',
      }).success,
    ).toBe(false)
    expect(
      backfillCommentsBody.safeParse({
        targetIds: ['t1'],
        mode: 'manual',
        comments: [],
      }).success,
    ).toBe(false)

    // phần tử không có chữ và không có mediaId -> fail
    expect(
      backfillCommentsBody.safeParse({
        targetIds: ['t1'],
        mode: 'manual',
        comments: [{ text: '   ' }],
      }).success,
    ).toBe(false)

    // có chữ hoặc có mediaId -> ok
    expect(
      backfillCommentsBody.safeParse({
        targetIds: ['t1'],
        mode: 'manual',
        onlyIfEmpty: false,
        comments: [{ text: 'Cmt 1' }, { text: '', mediaId: UUID_1 }],
      }).success,
    ).toBe(true)
  })
})
