import type { TargetStatus } from '@tap/shared'
import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { fbAccounts } from './fb-accounts'
import { pages } from './pages'
import { posts } from './posts'

export const postTargets = pgTable(
  'post_targets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id),
    pageId: text('page_id')
      .notNull()
      .references(() => pages.id),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
    originalScheduledAt: timestamp('original_scheduled_at', {
      withTimezone: true,
    }).notNull(),
    renderedContent: text('rendered_content'),
    renderedComment: text('rendered_comment'),
    status: text('status').$type<TargetStatus>().notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    publishingStartedAt: timestamp('publishing_started_at', {
      withTimezone: true,
    }),
    fbPostId: text('fb_post_id'),
    permalink: text('permalink'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    commentWarning: text('comment_warning'),
    fbScheduledAt: timestamp('fb_scheduled_at', { withTimezone: true }),
    note: text('note'),
    commentDueAt: timestamp('comment_due_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    /** Tài khoản có token đã đăng bài chính (hoặc đẩy lịch lên Facebook). */
    publishedByAccountId: text('published_by_account_id').references(
      () => fbAccounts.id,
      { onDelete: 'set null' },
    ),
    removedFromQueueAt: timestamp('removed_from_queue_at', {
      withTimezone: true,
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique('post_targets_post_page_uq').on(t.postId, t.pageId),
    index('post_targets_status_scheduled_idx').on(t.status, t.scheduledAt),
    index('post_targets_page_published_idx').on(t.pageId, t.publishedAt),
  ],
)
