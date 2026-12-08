import { describe, expect, it } from 'vitest'
import {
  plannedTargetSchema,
  postDraftSchema,
  updateTargetSchema,
} from './post.schema'

const base = {
  content: 'xin chào',
  mediaIds: [] as string[],
  pageIds: ['p1'],
  schedule: { mode: 'now' as const },
}

describe('postDraftSchema', () => {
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
