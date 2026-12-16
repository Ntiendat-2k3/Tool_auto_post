import type { CommentDraftItem, PostKind } from '@tap/shared'
import { jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const posts = pgTable('posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').$type<PostKind>().notNull(),
  content: text('content').notNull().default(''),
  linkUrl: text('link_url'),
  firstComment: text('first_comment'),
  comments: jsonb('comments').$type<CommentDraftItem[]>(),
  sourceFilename: text('source_filename'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
