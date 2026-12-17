import { describe, expect, it } from 'vitest'
import { parseEnv } from './env'

const K = Buffer.alloc(32, 1).toString('base64')

describe('parseEnv', () => {
  it('ném lỗi có tên biến sai', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/)
  })

  it('ép PORT thành số', () => {
    expect(
      parseEnv({ DATABASE_URL: 'postgres://a', PORT: '3000', TOKEN_ENC_KEY: K })
        .PORT,
    ).toBe(3000)
  })

  it('PORT mặc định 3000', () => {
    expect(
      parseEnv({ DATABASE_URL: 'postgres://a', TOKEN_ENC_KEY: K }).PORT,
    ).toBe(3000)
  })
})

describe('parseEnv: TOKEN_ENC_KEY và MEDIA_DIR', () => {
  const base = { DATABASE_URL: 'postgres://a' }
  const key32 = Buffer.alloc(32, 1).toString('base64')

  it('thiếu TOKEN_ENC_KEY thì lỗi có tên biến', () => {
    expect(() => parseEnv(base)).toThrow(/TOKEN_ENC_KEY/)
  })

  it('khoá không đủ 32 byte thì lỗi', () => {
    expect(() =>
      parseEnv({
        ...base,
        TOKEN_ENC_KEY: Buffer.alloc(16, 1).toString('base64'),
      }),
    ).toThrow(/TOKEN_ENC_KEY/)
  })

  it('MEDIA_DIR mặc định data/media', () => {
    expect(parseEnv({ ...base, TOKEN_ENC_KEY: key32 }).MEDIA_DIR).toBe(
      'data/media',
    )
  })
})
it('normalizes optional Gemini key', () => {
  const parse = (GEMINI_API_KEY: string) =>
    parseEnv({ DATABASE_URL: 'db', TOKEN_ENC_KEY: K, GEMINI_API_KEY })
      .GEMINI_API_KEY
  expect(parse(' abc ')).toBe('abc')
  expect(parse(' ')).toBeUndefined()
})
