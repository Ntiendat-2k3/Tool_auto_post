import type { PageStatus, PublishMode } from '@tap/shared'
import { eq, inArray, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { pages } from '../../db/schema'

export type PageRow = {
  id: string
  name: string
  pictureUrl: string | null
  accessToken: string | null
  status: PageStatus
  publishMode: PublishMode
}

export type PageUpsert = {
  id: string
  name: string
  pictureUrl: string | null
  accessToken: string
}

export type PagesRepository = {
  list(): Promise<PageRow[]>
  get(id: string): Promise<PageRow | null>
  getMany(ids: string[]): Promise<PageRow[]>
  upsertMany(rows: PageUpsert[]): Promise<void>
  setStatus(id: string, status: PageStatus): Promise<void>
}

const columns = {
  id: pages.id,
  name: pages.name,
  pictureUrl: pages.pictureUrl,
  accessToken: pages.accessToken,
  status: pages.status,
  publishMode: pages.publishMode,
}

export function createPagesRepository(
  db: ReturnType<typeof createDb>['db'],
): PagesRepository {
  return {
    list() {
      return db.select(columns).from(pages).orderBy(pages.name)
    },
    async get(id) {
      const rows = await db.select(columns).from(pages).where(eq(pages.id, id))
      return rows[0] ?? null
    },
    async getMany(ids) {
      if (ids.length === 0) return []
      return db.select(columns).from(pages).where(inArray(pages.id, ids))
    },
    async upsertMany(rows) {
      if (rows.length === 0) return
      const now = new Date()
      await db.transaction(async (tx) => {
        for (const r of rows) {
          await tx
            .insert(pages)
            .values({ ...r, status: 'active' })
            .onConflictDoUpdate({
              target: pages.id,
              set: {
                name: r.name,
                pictureUrl: r.pictureUrl,
                accessToken: r.accessToken,
                status: sql`CASE WHEN ${pages.status} = 'disabled' THEN 'disabled' ELSE 'active' END`,
                updatedAt: now,
              },
            })
        }
      })
    },
    async setStatus(id, status) {
      await db
        .update(pages)
        .set({ status, updatedAt: new Date() })
        .where(eq(pages.id, id))
    },
  }
}
