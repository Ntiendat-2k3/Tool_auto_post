import type { ContentMode, PoolKind } from '@tap/shared'
import { pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core'
import { contentPools } from './content-pools'

export const poolAssignments = pgTable(
  'pool_assignments',
  {
    ownerType: text('owner_type').$type<'page' | 'group'>().notNull(),
    ownerId: text('owner_id').notNull(),
    kind: text('kind').$type<PoolKind>().notNull(),
    poolId: uuid('pool_id').references(() => contentPools.id, {
      onDelete: 'cascade',
    }),
    mode: text('mode').$type<ContentMode>(),
    linkPoolId: uuid('link_pool_id').references(() => contentPools.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [primaryKey({ columns: [t.ownerType, t.ownerId, t.kind] })],
)
