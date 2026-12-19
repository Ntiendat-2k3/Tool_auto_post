import { desc, lt, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { inboxRecent } from '../../db/schema'

export const MAX_RECENT = 500

export type InboxRecent = { file: string; result: string; at: string }

export type InboxRecentStore = {
  add(entry: InboxRecent): Promise<void>
  /** Mới nhất trước, tối đa MAX_RECENT dòng. */
  list(): Promise<InboxRecent[]>
}

export function createInboxRecentStore(
  db: ReturnType<typeof createDb>['db'],
): InboxRecentStore {
  return {
    async add(e) {
      await db
        .insert(inboxRecent)
        .values({ file: e.file, result: e.result, at: new Date(e.at) })
      // Giữ đúng MAX_RECENT dòng mới nhất.
      await db
        .delete(inboxRecent)
        .where(
          lt(
            inboxRecent.id,
            sql`(select min(id) from (select id from ${inboxRecent} order by id desc limit ${MAX_RECENT}) t)`,
          ),
        )
    },
    async list() {
      const rows = await db
        .select()
        .from(inboxRecent)
        .orderBy(desc(inboxRecent.id))
        .limit(MAX_RECENT)
      return rows.map((r) => ({
        file: r.file,
        result: r.result,
        at: r.at.toISOString(),
      }))
    },
  }
}
