import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, link, lstat, mkdir, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'

export async function sha256Of(path: string) {
  const h = createHash('sha256')
  await pipeline(createReadStream(path), h)
  return h.digest('hex')
}

async function regular(path: string) {
  const info = await lstat(path).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null
    throw err
  })
  if (info && !info.isFile()) throw new Error('Đường dẫn video không hợp lệ')
  return !!info
}

// Chỉ xử lý đường dẫn đích riêng của lần nhập đã được cấp quyền trong DB.
export async function transferVideo(
  source: string,
  dest: string,
  sha: string,
  ops: {
    rename: typeof rename
    copyFile: typeof copyFile
    remove?: (path: string) => Promise<void>
  } = { rename, copyFile },
) {
  await mkdir(dirname(dest), { recursive: true })
  // Staging cùng ổ nguồn, tên ổn định để có thể tiếp tục sau khi worker dừng.
  const staged = join(dirname(source), `.${basename(dest)}.inbox-part`)
  if (await regular(dest)) {
    if ((await sha256Of(dest)) !== sha) throw new Error('File đích không khớp')
    if ((await regular(staged)) && (await sha256Of(staged)) === sha)
      await cleanup()
    return
  }
  if (!(await regular(staged))) {
    if (!(await regular(source))) throw new Error('Không có video nguồn')
    await rename(source, staged)
  }
  async function restore() {
    // Tạo liên kết chỉ khi tên gốc còn trống. Giữ bản tạm nếu đã có video mới.
    try {
      await link(staged, source)
      await rm(staged)
    } catch {
      console.warn('[inbox] Giữ bản tạm để kiểm tra:', staged)
    }
  }
  async function cleanup() {
    try {
      await (ops.remove ?? rm)(staged)
    } catch {
      console.warn(
        '[inbox] Đã xác minh video trong kho, chưa dọn được bản tạm:',
        staged,
      )
    }
  }
  try {
    if (!(await regular(staged)) || (await sha256Of(staged)) !== sha)
      throw new Error('Video nguồn đã thay đổi')
    try {
      await ops.rename(staged, dest)
      return
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e
    }
    const temp = `${dest}.${randomUUID()}.part`
    try {
      await ops.copyFile(staged, temp)
      if ((await sha256Of(temp)) !== sha)
        throw new Error('Bản sao video chưa đầy đủ')
      await rename(temp, dest)
    } catch (e) {
      await rm(temp, { force: true }).catch(() => {})
      throw e
    }
  } catch (e) {
    await restore()
    throw e
  }
  await cleanup()
}
