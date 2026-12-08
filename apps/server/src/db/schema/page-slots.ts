import { sql } from 'drizzle-orm'
import { pgTable, smallint, text, uuid } from 'drizzle-orm/pg-core'
import { pages } from './pages'

export const pageSlots = pgTable('page_slots', {
  id: uuid('id').primaryKey().defaultRandom(),
  pageId: text('page_id')
    .notNull()
    .references(() => pages.id, { onDelete: 'cascade' }),
  timeOfDay: text('time_of_day').notNull(),
  weekdays: smallint('weekdays')
    .array()
    .notNull()
    .default(sql`'{0,1,2,3,4,5,6}'::smallint[]`),
})
