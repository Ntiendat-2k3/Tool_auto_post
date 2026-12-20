import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseFolderName } from './folder-names'

export const SKILL_FILE = 'skill.md'
/** Đủ cho mô tả giọng văn và vài caption mẫu, không làm Gemini ngợp. */
export const MAX_SKILL_CHARS = 4000

/**
 * Đọc hướng dẫn viết caption của trang từ `<thư mục trang>/skill.md` trong
 * thư mục nhập. Đọc mỗi lần gọi để sửa file là có hiệu lực ngay.
 * Không có thư mục, file hoặc file trống ⇒ null.
 */
export async function readPageSkill(
  inboxDir: string,
  pageId: string,
): Promise<string | null> {
  let dirs: string[]
  try {
    dirs = await readdir(inboxDir)
  } catch {
    return null
  }
  const folder = dirs.find((d) => parseFolderName(d)?.id === pageId)
  if (!folder) return null
  try {
    const text = (
      await readFile(join(inboxDir, folder, SKILL_FILE), 'utf8')
    ).trim()
    return text ? text.slice(0, MAX_SKILL_CHARS) : null
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw e
  }
}
