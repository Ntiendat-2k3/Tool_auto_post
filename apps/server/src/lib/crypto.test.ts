import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createCipher } from './crypto'

const key = () => randomBytes(32).toString('base64')

describe('createCipher', () => {
  it('giải mã ra đúng bản rõ', () => {
    const c = createCipher(key())
    expect(c.decrypt(c.encrypt('abc'))).toBe('abc')
  })

  it('hai lần mã hoá cho hai chuỗi khác nhau', () => {
    const c = createCipher(key())
    expect(c.encrypt('abc')).not.toBe(c.encrypt('abc'))
  })

  it('đổi một ký tự ciphertext thì giải mã ném lỗi', () => {
    const c = createCipher(key())
    const [iv, tag, data] = c.encrypt('abc').split(':') as [
      string,
      string,
      string,
    ]
    const flipped = Buffer.from(data, 'base64')
    flipped[0] = (flipped[0] ?? 0) ^ 1
    expect(() =>
      c.decrypt(`${iv}:${tag}:${flipped.toString('base64')}`),
    ).toThrow()
  })

  it('khoá 16 byte bị từ chối', () => {
    expect(() => createCipher(randomBytes(16).toString('base64'))).toThrow()
  })
})
