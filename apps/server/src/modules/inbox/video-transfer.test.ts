import { createHash } from 'node:crypto'
import {
  copyFile,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { transferVideo } from './video-transfer'

let dir: string, source: string, dest: string
const hash = createHash('sha256').update('video').digest('hex')
const across = async () => {
  throw Object.assign(Error('cross'), { code: 'EXDEV' })
}
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'move-inbox-'))
  source = join(dir, 'x.mp4')
  dest = join(dir, 'media', 'y.mp4')
  await writeFile(source, 'video')
})
afterEach(() => rm(dir, { recursive: true, force: true }))
it('khác ổ, kiểm tra bản chép trước khi xóa nguồn', async () => {
  await transferVideo(source, dest, hash, { rename: across, copyFile })
  expect(await readFile(dest, 'utf8')).toBe('video')
  await expect(readFile(source)).rejects.toMatchObject({ code: 'ENOENT' })
  await writeFile(source, 'video mới')
  await transferVideo(source, dest, hash)
  expect(await readFile(source, 'utf8')).toBe('video mới')
})
it('bản sao thiếu dữ liệu vẫn giữ nguồn', async () => {
  await expect(
    transferVideo(source, dest, hash, {
      rename: across,
      copyFile: async (_, to) => writeFile(to, 'bad'),
    }),
  ).rejects.toThrow()
  expect(await readFile(source, 'utf8')).toBe('video')
  await expect(readFile(dest)).rejects.toMatchObject({ code: 'ENOENT' })
})
it('khôi phục không di chuyển nội dung mới hoặc ghi đè đích đã có', async () => {
  await writeFile(source, 'khác')
  await expect(transferVideo(source, dest, hash)).rejects.toThrow()
  expect(await readFile(source, 'utf8')).toBe('khác')
  await writeFile(dest, 'đích')
  await writeFile(source, 'video')
  await expect(transferVideo(source, dest, hash)).rejects.toThrow()
  expect(await readFile(dest, 'utf8')).toBe('đích')
})

it('file mới cùng tên trong lúc sao chép khác ổ phải được giữ lại', async () => {
  await transferVideo(source, dest, hash, {
    rename: across,
    async copyFile(from, to) {
      await copyFile(from, to)
      await writeFile(source, 'video khác')
    },
  })
  expect(await readFile(dest, 'utf8')).toBe('video')
  expect(await readFile(source, 'utf8')).toBe('video khác')
})
it('file thay thế trước rename không bị di chuyển theo hash cũ', async () => {
  await transferVideo(source, dest, hash, {
    async rename(from, to) {
      await writeFile(source, 'mới')
      await rename(from, to)
    },
    copyFile,
  })
  expect(await readFile(dest, 'utf8')).toBe('video')
  expect(await readFile(source, 'utf8')).toBe('mới')
})
it('tiếp tục được khi worker dừng giữa hai bước di chuyển', async () => {
  await rename(source, join(dir, `.${basename(dest)}.inbox-part`))
  await transferVideo(source, dest, hash)
  expect(await readFile(dest, 'utf8')).toBe('video')
})
it('giữ bản đã xác minh khi dọn file tạm bị lỗi', async () => {
  await transferVideo(source, dest, hash, {
    rename: across,
    copyFile,
    remove: async () => {
      throw Error('busy')
    },
  })
  expect(
    await readFile(join(dir, `.${basename(dest)}.inbox-part`), 'utf8'),
  ).toBe('video')
  expect(await readFile(dest, 'utf8')).toBe('video')
})
