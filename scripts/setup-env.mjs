// Tạo .env từ .env.example nếu chưa có, và sinh TOKEN_ENC_KEY nếu chưa có.
// Không bao giờ ghi đè khoá đã tồn tại.
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const envFile = resolve(root, '.env')
const example = resolve(root, '.env.example')

if (!existsSync(envFile)) {
  writeFileSync(
    envFile,
    existsSync(example) ? readFileSync(example, 'utf8') : '',
  )
  console.log('Đã tạo .env từ .env.example')
}

let content = readFileSync(envFile, 'utf8')
if (/^TOKEN_ENC_KEY=\S/m.test(content)) {
  console.log('TOKEN_ENC_KEY đã có, giữ nguyên.')
} else {
  const key = randomBytes(32).toString('base64')
  // bỏ dòng TOKEN_ENC_KEY rỗng (nếu có) để không bị trùng
  content = content.replace(/^TOKEN_ENC_KEY=.*\r?\n?/m, '')
  if (content.length > 0 && !content.endsWith('\n')) content += '\n'
  writeFileSync(envFile, `${content}TOKEN_ENC_KEY=${key}\n`)
  console.log('Đã sinh TOKEN_ENC_KEY mới trong .env')
}
