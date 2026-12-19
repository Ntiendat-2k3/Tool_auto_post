import type { PageStatus, PublishMode } from '@tap/shared'
import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { pageGroups } from './page-groups'

export const pages = pgTable('pages', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  about: text('about'),
  pictureUrl: text('picture_url'),
  accessToken: text('access_token'),
  removedAt: timestamp('removed_at', { withTimezone: true }),
  status: text('status').$type<PageStatus>().notNull().default('active'),
  publishMode: text('publish_mode')
    .$type<PublishMode>()
    .notNull()
    .default('tool'),
  groupId: uuid('group_id').references(() => pageGroups.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
