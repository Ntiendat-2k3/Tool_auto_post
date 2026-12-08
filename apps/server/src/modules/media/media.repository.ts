import { eq } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { media } from '../../db/schema'

export type MediaRow = {
  id: string
  path: string | null
  mime: string
  size: number
  kind: 'image' | 'video'
  width: number | null
  height: number | null
  durationSec: number | null
}

export type MediaInsert = Omit<MediaRow, 'id' | 'path'> & {
  path: string
} & {
  sha256?: string
  source?: 'upload' | 'inbox'
}

export type MediaRepository = {
  insert(row: MediaInsert): Promise<MediaRow>
  get(id: string): Promise<MediaRow | null>
}

/** Phần mở rộng cho thư mục nhập: chống trùng theo SHA-256 và gỡ media khi nhập lỗi. */
export type MediaStore = MediaRepository & {
  findBySha256(sha256: string): Promise<string | null>
  remove(id: string): Promise<void>
}

const columns = {
  id: media.id,
  path: media.path,
  mime: media.mime,
  size: media.size,
  kind: media.kind,
  width: media.width,
  height: media.height,
  durationSec: media.durationSec,
}

export function createMediaRepository(
  db: ReturnType<typeof createDb>['db'],
): MediaStore {
  return {
    async insert(row) {
      const [r] = await db.insert(media).values(row).returning(columns)
      if (!r) throw new Error('Không lưu được media')
      return r
    },
    async findBySha256(sha256) {
      const rows = await db
        .select({ id: media.id })
        .from(media)
        .where(eq(media.sha256, sha256))
        .limit(1)
      return rows[0]?.id ?? null
    },
    async remove(id) {
      await db.delete(media).where(eq(media.id, id))
    },
    async get(id) {
      // id không phải uuid sẽ làm Postgres báo lỗi, coi như không tìm thấy
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          id,
        )
      )
        return null
      const rows = await db.select(columns).from(media).where(eq(media.id, id))
      return rows[0] ?? null
    },
  }
}
