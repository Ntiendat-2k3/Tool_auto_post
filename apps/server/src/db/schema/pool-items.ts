import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { contentPools } from './content-pools'

export const poolItems = pgTable('pool_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  poolId: uuid('pool_id')
    .notNull()
    .references(() => contentPools.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  usedRound: integer('used_round').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
