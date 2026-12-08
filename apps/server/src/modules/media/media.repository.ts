import { eq } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { media } from '../../db/schema'

export type MediaRow = {
  id: string
  path: string
  mime: string
  size: number
  kind: 'image' | 'video'
  width: number | null
  height: number | null
  durationSec: number | null
}

export type MediaInsert = Omit<MediaRow, 'id'>

export type MediaRepository = {
  insert(row: MediaInsert): Promise<MediaRow>
  get(id: string): Promise<MediaRow | null>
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
): MediaRepository {
  return {
    async insert(row) {
      const [r] = await db.insert(media).values(row).returning(columns)
      if (!r) throw new Error('Không lưu được media')
      return r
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
