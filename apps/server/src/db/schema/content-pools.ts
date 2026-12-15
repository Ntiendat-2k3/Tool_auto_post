import type { PoolKind, PoolStrategy } from '@tap/shared'
import {
  type AnyPgColumn,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

export const contentPools = pgTable('content_pools', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').$type<PoolKind>().notNull(),
  name: text('name').notNull(),
  strategy: text('strategy').$type<PoolStrategy>().notNull().default('random'),
  linkedLinkPoolId: uuid('linked_link_pool_id').references(
    (): AnyPgColumn => contentPools.id,
    { onDelete: 'set null' },
  ),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
