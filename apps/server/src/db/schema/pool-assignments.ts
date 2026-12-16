import type { AssignmentMode, CommentImageMode, PoolKind } from '@tap/shared'
import { integer, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core'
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
    mode: text('mode').$type<AssignmentMode>(),
    linkPoolId: uuid('link_pool_id').references(() => contentPools.id, {
      onDelete: 'set null',
    }),
    commentCount: integer('comment_count'),
    imageMode: text('image_mode').$type<CommentImageMode>(),
    imagePoolId: uuid('image_pool_id').references(() => contentPools.id, {
      onDelete: 'set null',
    }),
    imageCount: integer('image_count'),
  },
  (t) => [primaryKey({ columns: [t.ownerType, t.ownerId, t.kind] })],
)
