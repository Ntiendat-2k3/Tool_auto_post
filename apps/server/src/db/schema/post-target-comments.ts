import type { CommentStatus } from '@tap/shared'
import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { media } from './media'
import { postTargets } from './post-targets'

export const postTargetComments = pgTable(
  'post_target_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    targetId: uuid('target_id')
      .notNull()
      .references(() => postTargets.id, { onDelete: 'cascade' }),
    orderIndex: integer('order_index').notNull().default(0),
    text: text('text').notNull().default(''),
    mediaId: uuid('media_id').references(() => media.id, {
      onDelete: 'set null',
    }),
    status: text('status').$type<CommentStatus>().notNull().default('pending'),
    fbCommentId: text('fb_comment_id'),
    postedAt: timestamp('posted_at', { withTimezone: true }),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('post_target_comments_target_order_idx').on(t.targetId, t.orderIndex),
    index('post_target_comments_media_idx').on(t.mediaId),
  ],
)
