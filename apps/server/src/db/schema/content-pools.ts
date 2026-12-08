import type { PoolKind } from '@tap/shared'
import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const contentPools = pgTable('content_pools', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').$type<PoolKind>().notNull(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
