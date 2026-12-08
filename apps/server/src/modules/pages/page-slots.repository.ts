import { asc, eq } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { pageSlots } from '../../db/schema'

export type SlotRow = { id: string; timeOfDay: string; weekdays: number[] }
export type SlotInput = { timeOfDay: string; weekdays: number[] }

export type PageSlotsRepository = {
  list(pageId: string): Promise<SlotRow[]>
  replace(pageId: string, slots: SlotInput[]): Promise<SlotRow[]>
}

export function createPageSlotsRepository(
  db: ReturnType<typeof createDb>['db'],
): PageSlotsRepository {
  return {
    list(pageId) {
      return db
        .select({
          id: pageSlots.id,
          timeOfDay: pageSlots.timeOfDay,
          weekdays: pageSlots.weekdays,
        })
        .from(pageSlots)
        .where(eq(pageSlots.pageId, pageId))
        .orderBy(asc(pageSlots.timeOfDay))
    },
    replace(pageId, slots) {
      return db.transaction(async (tx) => {
        await tx.delete(pageSlots).where(eq(pageSlots.pageId, pageId))
        if (slots.length === 0) return []
        return tx
          .insert(pageSlots)
          .values(slots.map((s) => ({ pageId, ...s })))
          .returning({
            id: pageSlots.id,
            timeOfDay: pageSlots.timeOfDay,
            weekdays: pageSlots.weekdays,
          })
      })
    },
  }
}
