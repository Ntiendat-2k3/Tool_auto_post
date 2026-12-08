import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const ALGO = 'aes-256-gcm'
const IV_BYTES = 12

export function createCipher(keyBase64: string) {
  const key = Buffer.from(keyBase64, 'base64')
  if (key.length !== 32) {
    throw new Error('Khoá mã hoá phải đúng 32 byte (base64)')
  }
  return {
    encrypt(plain: string): string {
      const iv = randomBytes(IV_BYTES)
      const cipher = createCipheriv(ALGO, key, iv)
      const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
      return [iv, cipher.getAuthTag(), data]
        .map((b) => b.toString('base64'))
        .join(':')
    },
    decrypt(enc: string): string {
      const parts = enc.split(':')
      if (parts.length !== 3) throw new Error('Chuỗi mã hoá không hợp lệ')
      const [iv, tag, data] = parts.map((p) => Buffer.from(p, 'base64')) as [
        Buffer,
        Buffer,
        Buffer,
      ]
      const decipher = createDecipheriv(ALGO, key, iv)
      decipher.setAuthTag(tag)
      return Buffer.concat([decipher.update(data), decipher.final()]).toString(
        'utf8',
      )
    },
  }
}
