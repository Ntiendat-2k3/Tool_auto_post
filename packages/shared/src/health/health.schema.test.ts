import { describe, expect, it } from 'vitest'
import { healthResponseSchema } from './health.schema'

describe('healthResponseSchema', () => {
  it('chấp nhận phản hồi hợp lệ', () => {
    expect(() =>
      healthResponseSchema.parse({
        api: 'ok',
        db: 'error',
        checkedAt: new Date().toISOString(),
      }),
    ).not.toThrow()
  })

  it('từ chối phản hồi sai', () => {
    expect(
      healthResponseSchema.safeParse({ api: 'ok', db: 'down', checkedAt: 'x' })
        .success,
    ).toBe(false)
  })
})
