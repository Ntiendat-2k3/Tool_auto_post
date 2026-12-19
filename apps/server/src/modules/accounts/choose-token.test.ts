import { describe, expect, it } from 'vitest'
import { chooseToken, type TokenRow } from './choose-token'

const row = (
  accountId: string,
  lastUsedAt: Date | null,
  over: Partial<TokenRow> = {},
): TokenRow => ({
  pageId: 'p1',
  accountId,
  accessToken: `enc-${accountId}`,
  status: 'active',
  lastUsedAt,
  accountStatus: 'active',
  ...over,
})

describe('chooseToken', () => {
  it('chọn token dùng lâu nhất chưa dùng, null trước', () => {
    const rows = [
      row('a', new Date(2000)),
      row('b', null),
      row('c', new Date(1000)),
    ]
    expect(chooseToken(rows, () => 0)?.accountId).toBe('b')
  })

  it('bỏ token invalid, tài khoản disabled và token đã thử', () => {
    const rows = [
      row('a', null, { status: 'invalid' }),
      row('b', null, { accountStatus: 'disabled' }),
      row('c', new Date(5)),
      row('d', new Date(1)),
    ]
    expect(chooseToken(rows, () => 0, new Set(['d']))?.accountId).toBe('c')
  })

  it('tài khoản token_invalid (user token hết hạn) vẫn được chọn', () => {
    expect(
      chooseToken([row('a', null, { accountStatus: 'token_invalid' })], () => 0)
        ?.accountId,
    ).toBe('a')
  })

  it('xoay đều giữa 3 token sau 6 lần dùng', () => {
    const rows = [row('a', null), row('b', null), row('c', null)]
    const count: Record<string, number> = {}
    for (let i = 0; i < 6; i++) {
      const r = chooseToken(rows, () => 0.5) as TokenRow
      count[r.accountId] = (count[r.accountId] ?? 0) + 1
      r.lastUsedAt = new Date(i + 1)
    }
    expect(count).toEqual({ a: 2, b: 2, c: 2 })
  })
})
