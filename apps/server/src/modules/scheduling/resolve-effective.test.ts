import { describe, expect, it } from 'vitest'
import { resolveEffective } from './resolve-effective'

describe('resolveEffective', () => {
  const P = { v: 'page' }
  const G = { v: 'global' }

  it('có trang => lấy trang', () => {
    expect(resolveEffective({ page: P, global: G })).toBe(P)
  })
  it('thiếu trang => mặc định chung', () => {
    expect(resolveEffective({ page: null, global: G })).toBe(G)
  })
})
