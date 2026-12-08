import type { PageStatus, PublishMode } from '@tap/shared'
import { pgTable, text, timestamp } from 'drizzle-orm/pg-core'

export const pages = pgTable('pages', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  pictureUrl: text('picture_url'),
  accessToken: text('access_token'),
  status: text('status').$type<PageStatus>().notNull().default('active'),
  publishMode: text('publish_mode')
    .$type<PublishMode>()
    .notNull()
    .default('tool'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
