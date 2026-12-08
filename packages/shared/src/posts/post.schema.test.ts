import { describe, expect, it } from 'vitest'
import { postDraftSchema } from './post.schema'

const base = {
  content: 'xin chào',
  mediaIds: [] as string[],
  pageIds: ['p1'],
  schedule: { mode: 'now' as const },
}

describe('postDraftSchema', () => {
  it('link thiếu linkUrl thì fail', () => {
    expect(postDraftSchema.safeParse({ ...base, kind: 'link' }).success).toBe(
      false,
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
  it('text rỗng thì fail', () => {
    expect(
      postDraftSchema.safeParse({ ...base, kind: 'text', content: '' }).success,
    ).toBe(false)
  })
})
