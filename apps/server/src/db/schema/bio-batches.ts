import type { BioBatchDto } from '@tap/shared'
import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { contentPools } from './content-pools'
import { pageGroups } from './page-groups'

export const bioBatches = pgTable('bio_batches', {
  id: uuid('id').primaryKey().defaultRandom(),
  scope: text('scope').$type<BioBatchDto['scope']>().notNull(),
  groupId: uuid('group_id').references(() => pageGroups.id, {
    onDelete: 'set null',
  }),
  mode: text('mode').$type<BioBatchDto['mode']>().notNull(),
  poolId: uuid('pool_id').references(() => contentPools.id, {
    onDelete: 'set null',
  }),
  status: text('status')
    .$type<BioBatchDto['status']>()
    .notNull()
    .default('queued'),
  totalCount: integer('total_count').notNull(),
  doneCount: integer('done_count').notNull().default(0),
  failedCount: integer('failed_count').notNull().default(0),
  undoneCount: integer('undone_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
