import { sql } from 'drizzle-orm'
import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { media } from './media'

export const videoImports = pgTable(
  'video_imports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Chỉ xác minh file trong khi chuyển và khôi phục.
    sha256: text('sha256').notNull(),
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
    captionSource: text('caption_source').$type<
      'gemini' | 'filename' | 'manual'
    >(),
    reason: text('reason'),
    removedAt: timestamp('removed_at', { withTimezone: true }),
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
    uniqueIndex('video_imports_moving_source_idx')
      .on(t.sourcePath)
      .where(sql`${t.stage} = 'moving'`),
    index('video_imports_created_id_idx').on(t.createdAt, t.id),
    index('video_imports_lease_idx').on(t.stage, t.leaseExpiresAt),
  ],
)
