import { sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { settings } from '../../db/schema'

export type SettingsRepository = {
  getAll(): Promise<Record<string, string>>
  setMany(kv: Record<string, string>): Promise<void>
}

export function createSettingsRepository(
  db: ReturnType<typeof createDb>['db'],
): SettingsRepository {
  return {
    async getAll() {
      const rows = await db.select().from(settings)
      return Object.fromEntries(rows.map((r) => [r.key, r.value]))
    },
    async setMany(kv) {
      const rows = Object.entries(kv).map(([key, value]) => ({ key, value }))
      if (rows.length === 0) return
      await db
        .insert(settings)
        .values(rows)
        .onConflictDoUpdate({
          target: settings.key,
          set: { value: sql`excluded.value` },
        })
    },
  }
}
