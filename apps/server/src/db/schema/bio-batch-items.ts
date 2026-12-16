import type { BioBatchItemDto } from '@tap/shared'
import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { bioBatches } from './bio-batches'
import { pages } from './pages'

export const bioBatchItems = pgTable(
  'bio_batch_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => bioBatches.id, {
        onDelete: 'cascade',
      }),
    pageId: text('page_id')
      .notNull()
      .references(() => pages.id, {
        onDelete: 'cascade',
      }),
    pageName: text('page_name').notNull(),
    previousAbout: text('previous_about'),
    nextAbout: text('next_about').notNull(),
    status: text('status')
      .$type<BioBatchItemDto['status']>()
      .notNull()
      .default('pending'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('bio_batch_items_batch_idx').on(table.batchId),
    index('bio_batch_items_page_idx').on(table.pageId),
  ],
)
