import {
  bigint,
  index,
  integer,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { posts } from './posts'

export const media = pgTable(
  'media',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    postId: uuid('post_id').references(() => posts.id),
    /** null sau khi file đã được dọn (deleted_at có giá trị). */
    path: text('path'),
    mime: text('mime').notNull(),
    size: bigint('size', { mode: 'number' }).notNull(),
    kind: text('kind').$type<'image' | 'video'>().notNull(),
    width: integer('width'),
    height: integer('height'),
    durationSec: real('duration_sec'),
    sha256: text('sha256'),
    source: text('source')
      .$type<'upload' | 'inbox'>()
      .notNull()
      .default('upload'),
    order: integer('order').notNull().default(0),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    removedFromLibraryAt: timestamp('removed_from_library_at', {
      withTimezone: true,
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('media_sha256_idx').on(t.sha256)],
)
