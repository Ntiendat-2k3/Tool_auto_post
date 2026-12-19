import { describe, expect, it } from 'vitest'
import { assignBody } from './pool.schema'

describe('assignBody', () => {
  it('chỉ nhận chủ sở hữu là trang', () => {
    const base = { ownerId: 'x', kind: 'caption', poolId: null }
    expect(assignBody.safeParse({ ...base, ownerType: 'page' }).success).toBe(
      true,
    )
    expect(assignBody.safeParse({ ...base, ownerType: 'group' }).success).toBe(
      false,
    )
  })
})
