import { sql } from 'drizzle-orm'
import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { contentPools } from './content-pools'
import { media } from './media'

export const poolItems = pgTable(
  'pool_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    poolId: uuid('pool_id')
      .notNull()
      .references(() => contentPools.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    seq: integer('seq'),
    mediaId: uuid('media_id').references(() => media.id, {
      onDelete: 'set null',
    }),
    usedRound: integer('used_round').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('pool_items_pool_seq_uidx')
      .on(t.poolId, t.seq)
      .where(sql`${t.seq} is not null`),
    index('pool_items_media_idx').on(t.mediaId),
  ],
)
