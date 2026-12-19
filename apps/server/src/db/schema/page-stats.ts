import {
  bigint,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'
import { pages } from './pages'

/**
 * Số liệu Facebook của trang theo ngày (giờ Việt Nam). Cột null = Facebook
 * không trả chỉ số đó (thiếu quyền hoặc chỉ số đã bị Meta bỏ).
 */
export const pageStatsDaily = pgTable(
  'page_stats_daily',
  {
    pageId: text('page_id')
      .notNull()
      .references(() => pages.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
    followers: integer('followers'),
    views: integer('views'),
    reach: integer('reach'),
    engagements: integer('engagements'),
    newFollows: integer('new_follows'),
    unfollows: integer('unfollows'),
    /** Lượt xem video ≥3 giây. */
    views3s: integer('views_3s'),
    /** Thời gian xem video (ms). */
    viewTimeMs: bigint('view_time_ms', { mode: 'number' }),
    /** Lượt xem hết hoặc ≥30 giây. */
    views30s: integer('views_30s'),
    /** Lượt xem từ người theo dõi / chưa theo dõi trang. */
    viewsFromFollowers: integer('views_from_followers'),
    viewsFromNonFollowers: integer('views_from_non_followers'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.day] })],
)

/** Bài đã lên trang (kể cả bài đăng tay ngoài tool) và số liệu mới nhất của nó. */
export const fbPostStats = pgTable(
  'fb_post_stats',
  {
    id: text('id').primaryKey(),
    pageId: text('page_id')
      .notNull()
      .references(() => pages.id, { onDelete: 'cascade' }),
    createdTime: timestamp('created_time', { withTimezone: true }).notNull(),
    message: text('message'),
    picture: text('picture'),
    permalink: text('permalink'),
    /** reel | video | photo | link | text */
    kind: text('kind').notNull().default('text'),
    videoId: text('video_id'),
    /** Thời lượng video (giây). */
    lengthSec: real('length_sec'),
    /** Lượt xem (post_media_view): số lần bài hiện trên màn hình người xem. */
    views: integer('views'),
    /** Người xem (post_total_media_view_unique). */
    viewers: integer('viewers'),
    /** Lượt phát video/reel (không tính phát lại). */
    plays: integer('plays'),
    replays: integer('replays'),
    /** Người theo dõi trang nhờ video này. */
    followsGained: integer('follows_gained'),
    viewTimeMs: bigint('view_time_ms', { mode: 'number' }),
    avgWatchMs: integer('avg_watch_ms'),
    views3s: integer('views_3s'),
    views60s: integer('views_60s'),
    /** Tỉ lệ người còn xem theo từng mốc của video (0..1), theo thứ tự mốc. */
    retention: jsonb('retention').$type<number[]>(),
    /** Lượt xem chia theo người xem có/không theo dõi trang. */
    viewsFromFollowers: integer('views_from_followers'),
    viewsFromNonFollowers: integer('views_from_non_followers'),
    /** Lượt xem ≥3 giây theo nguồn (page_owned / shared). */
    viewsByDistribution: jsonb('views_by_distribution').$type<
      Record<string, number>
    >(),
    /** Thời gian xem (ms) theo khoá tuổi-giới tính Facebook trả. */
    viewTimeByAgeGender: jsonb('view_time_by_age_gender').$type<
      Record<string, number>
    >(),
    /** Thời gian xem theo mã quốc gia. */
    viewTimeByCountry: jsonb('view_time_by_country').$type<
      Record<string, number>
    >(),
    reactions: integer('reactions').notNull().default(0),
    comments: integer('comments').notNull().default(0),
    shares: integer('shares').notNull().default(0),
    /** Cảm xúc theo loại (like, love, haha, wow, sorry, anger…). */
    reactionsByType: jsonb('reactions_by_type').$type<Record<string, number>>(),
    /** Lượt click. */
    clicks: integer('clicks'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('fb_post_stats_page_created_idx').on(t.pageId, t.createdTime)],
)

/** Mốc lượt xem của bài theo thời gian (tool tự ghi mỗi lần đồng bộ). */
export const fbPostSnapshots = pgTable(
  'fb_post_snapshots',
  {
    postId: text('post_id')
      .notNull()
      .references(() => fbPostStats.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull(),
    views: integer('views'),
    viewers: integer('viewers'),
  },
  (t) => [primaryKey({ columns: [t.postId, t.at] })],
)

/** Trạng thái đồng bộ số liệu của từng trang. */
export const pageStatsSync = pgTable('page_stats_sync', {
  pageId: text('page_id')
    .primaryKey()
    .references(() => pages.id, { onDelete: 'cascade' }),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull(),
  error: text('error'),
})
