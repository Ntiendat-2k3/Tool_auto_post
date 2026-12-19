import type { PageStatus, PublishMode } from '@tap/shared'
import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  notExists,
  or,
  sql,
} from 'drizzle-orm'
import type { createDb } from '../../db/client'
import {
  bioBatchItems,
  pages,
  postTargets,
  videoImports,
} from '../../db/schema'

export type PageRow = {
  id: string
  name: string
  about?: string | null
  pictureUrl: string | null
  accessToken: string | null
  status: PageStatus
  publishMode: PublishMode
  groupId: string | null
}

export type PageUpsert = {
  id: string
  name: string
  pictureUrl: string | null
  accessToken: string
  /** Chỉ áp cho trang mới; trang đã có giữ nguyên chế độ. */
  publishMode: PublishMode
}

export type PagesRepository = {
  removeMany?(ids: string[]): Promise<string[]>
  list(): Promise<PageRow[]>
  get(id: string): Promise<PageRow | null>
  getMany(ids: string[]): Promise<PageRow[]>
  upsertMany(rows: PageUpsert[]): Promise<void>
  setStatus(id: string, status: PageStatus): Promise<void>
  setPublishMode(id: string, mode: PublishMode): Promise<void>
  setAbout?(id: string, about: string | null): Promise<void>
}

const columns = {
  id: pages.id,
  name: pages.name,
  about: pages.about,
  pictureUrl: pages.pictureUrl,
  accessToken: pages.accessToken,
  status: pages.status,
  publishMode: pages.publishMode,
  groupId: pages.groupId,
}

export function createPagesRepository(
  db: ReturnType<typeof createDb>['db'],
): PagesRepository {
  const visible = isNull(pages.removedAt)
  return {
    async removeMany(ids) {
      const now = new Date()
      const removed = await db
        .update(pages)
        .set({
          status: 'disabled',
          groupId: null,
          accessToken: null,
          removedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            visible,
            inArray(pages.id, ids),
            notExists(
              db
                .select({ id: postTargets.id })
                .from(postTargets)
                .where(
                  and(
                    eq(postTargets.pageId, pages.id),
                    or(
                      inArray(postTargets.status, [
                        'queued',
                        'publishing',
                        'scheduled_on_fb',
                      ]),
                      and(
                        eq(postTargets.status, 'published'),
                        isNotNull(postTargets.commentDueAt),
                      ),
                    ),
                  ),
                ),
            ),
            notExists(
              db
                .select({ id: videoImports.id })
                .from(videoImports)
                .where(
                  and(
                    eq(videoImports.pageId, pages.id),
                    inArray(videoImports.stage, [
                      'moving',
                      'analyzing',
                      'ready',
                    ]),
                  ),
                ),
            ),
            notExists(
              db
                .select({ id: bioBatchItems.id })
                .from(bioBatchItems)
                .where(
                  and(
                    eq(bioBatchItems.pageId, pages.id),
                    eq(bioBatchItems.status, 'pending'),
                  ),
                ),
            ),
          ),
        )
        .returning({ id: pages.id })
      return removed.map((row) => row.id)
    },
    list() {
      return db.select(columns).from(pages).where(visible).orderBy(pages.name)
    },
    async get(id) {
      const rows = await db
        .select(columns)
        .from(pages)
        .where(and(visible, eq(pages.id, id)))
      return rows[0] ?? null
    },
    async getMany(ids) {
      if (ids.length === 0) return []
      return db
        .select(columns)
        .from(pages)
        .where(and(visible, inArray(pages.id, ids)))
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
                removedAt: null,
                status: sql`CASE WHEN ${pages.removedAt} is null and ${pages.status} = 'disabled' THEN 'disabled' ELSE 'active' END`,
                updatedAt: now,
              },
            })
        }
      })
    },
    async setPublishMode(id, mode) {
      await db
        .update(pages)
        .set({ publishMode: mode, updatedAt: new Date() })
        .where(and(visible, eq(pages.id, id)))
    },
    async setStatus(id, status) {
      await db
        .update(pages)
        .set({ status, updatedAt: new Date() })
        .where(and(visible, eq(pages.id, id)))
    },
    async setAbout(id, about) {
      await db
        .update(pages)
        .set({ about, updatedAt: new Date() })
        .where(and(visible, eq(pages.id, id)))
    },
  }
}
