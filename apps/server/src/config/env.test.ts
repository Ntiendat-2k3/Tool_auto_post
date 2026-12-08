import { describe, expect, it } from 'vitest'
import { parseEnv } from './env'

describe('parseEnv', () => {
  it('ném lỗi có tên biến sai', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/)
  })

  it('ép PORT thành số', () => {
    expect(parseEnv({ DATABASE_URL: 'postgres://a', PORT: '3000' }).PORT).toBe(
      3000,
    )
  })

  it('PORT mặc định 3000', () => {
    expect(parseEnv({ DATABASE_URL: 'postgres://a' }).PORT).toBe(3000)
  })
})
