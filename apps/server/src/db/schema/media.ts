import {
  bigint,
  integer,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { posts } from './posts'

export const media = pgTable('media', {
  id: uuid('id').primaryKey().defaultRandom(),
  postId: uuid('post_id').references(() => posts.id),
  path: text('path').notNull(),
  mime: text('mime').notNull(),
  size: bigint('size', { mode: 'number' }).notNull(),
  kind: text('kind').$type<'image' | 'video'>().notNull(),
  width: integer('width'),
  height: integer('height'),
  durationSec: real('duration_sec'),
  order: integer('order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
