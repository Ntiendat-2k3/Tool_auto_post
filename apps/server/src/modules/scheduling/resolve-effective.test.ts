import { describe, expect, it } from 'vitest'
import { resolveEffective } from './resolve-effective'

describe('resolveEffective', () => {
  const P = { v: 'page' }
  const X = { v: 'group' }
  const G = { v: 'global' }

  it('thiếu trang => lấy nhóm', () => {
    expect(resolveEffective({ page: null, group: X, global: G })).toBe(X)
  })
  it('có trang => lấy trang', () => {
    expect(resolveEffective({ page: P, group: X, global: G })).toBe(P)
  })
  it('thiếu cả hai => mặc định chung', () => {
    expect(resolveEffective({ global: G })).toBe(G)
  })
})
