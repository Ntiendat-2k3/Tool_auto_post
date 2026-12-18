import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { media } from './media'

export const videoImports = pgTable(
  'video_imports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sha256: text('sha256').notNull().unique(),
    filename: text('filename').notNull(),
    folder: text('folder').notNull(),
    originalFilename: text('original_filename').notNull(),
    originalFolder: text('original_folder').notNull(),
    sourcePath: text('source_path').notNull(),
    path: text('path').notNull(),
    mediaId: uuid('media_id')
      .unique()
      .references(() => media.id, { onDelete: 'set null' }),
    // Giữ nguyên đích lúc nhận để nhận biết trang/nhóm bị xóa khi tiếp tục.
    pageId: text('page_id'),
    groupId: uuid('group_id'),
    kind: text('kind').$type<'video' | 'reel'>().notNull(),
    caption: text('caption'),
    captionSource: text('caption_source').$type<'gemini' | 'filename'>(),
    reason: text('reason'),
    stage: text('stage')
      .$type<
        'moving' | 'analyzing' | 'ready' | 'stored' | 'linked' | 'failed'
      >()
      .notNull(),
    lease: uuid('lease').notNull(),
    leaseExpiresAt: timestamp('lease_expires_at', {
      withTimezone: true,
    }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('video_imports_created_id_idx').on(t.createdAt, t.id),
    index('video_imports_lease_idx').on(t.stage, t.leaseExpiresAt),
  ],
)
