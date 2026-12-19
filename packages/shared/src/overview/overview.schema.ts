import { z } from 'zod'

/** Kỳ ở trang "Tất cả trang". */
export const OVERVIEW_RANGES = [7, 30] as const
/** Kỳ ở trang chi tiết fanpage (như Facebook): 1 = hôm nay. */
export const PAGE_RANGES = [1, 7, 14, 28, 30, 60] as const
export const overviewRange = z.coerce
  .number()
  .refine((n) => (PAGE_RANGES as readonly number[]).includes(n))
  .catch(30)

const metric = z.object({
  /** Tổng trong khoảng đang xem; null = chưa có số liệu (thiếu quyền / chưa đồng bộ). */
  value: z.number().nullable(),
  /** Cùng chỉ số ở khoảng liền trước để tính tăng/giảm. */
  previous: z.number().nullable(),
})

export const overviewDay = z.object({
  day: z.string(),
  views: z.number().nullable(),
  engagements: z.number().nullable(),
  followers: z.number().nullable(),
  /** Số bài tool đã đăng trong ngày (mọi trang). */
  published: z.number(),
})

/** Bài trên trang (cho vạch/chấm đánh dấu trên biểu đồ và chú thích khi rê chuột). */
export const pagePostMark = z.object({
  id: z.string(),
  createdTime: z.string(),
  byTool: z.boolean(),
  kind: z.enum(['reel', 'video', 'photo', 'link', 'text']),
  views: z.number().nullable(),
  message: z.string().nullable(),
  picture: z.string().nullable(),
  permalink: z.string().nullable(),
  /** Lượt xem ÷ trung vị bài cùng trang, cùng loại (30 ngày). */
  distribution: z.number().nullable(),
})

export const overviewPage = z.object({
  id: z.string(),
  name: z.string(),
  pictureUrl: z.string().nullable(),
  status: z.enum(['active', 'token_invalid', 'disabled']),
  publishMode: z.enum(['tool', 'facebook']),
  followers: z.number().nullable(),
  followersChange: z.number().nullable(),
  views: metric,
  /** Người xem (reach) và tương tác của trang, khoảng này và khoảng trước. */
  reach: metric,
  engagements: metric,
  /** Lượt xem theo ngày trong khoảng, để vẽ đường nhỏ. */
  viewsSeries: z.array(z.number().nullable()),
  /** Lượt theo dõi mới / bỏ theo dõi trong khoảng và khoảng liền trước. */
  newFollows: metric,
  unfollows: metric,
  /** Lượt theo dõi mới / bỏ theo dõi theo ngày (null = Facebook chưa có số). */
  followsSeries: z.array(z.number().nullable()),
  unfollowsSeries: z.array(z.number().nullable()),
  /** Lượt xem video ≥3 giây, thời gian xem (ms), xem hết hoặc ≥30 giây: kỳ này và kỳ trước. */
  views3s: metric,
  viewTimeMs: metric,
  views30s: metric,
  views3sSeries: z.array(z.number().nullable()),
  viewTimeSeries: z.array(z.number().nullable()),
  views30sSeries: z.array(z.number().nullable()),
  /** Lượt xem của trang từ người theo dõi / chưa theo dõi (breakdown is_from_followers). */
  viewsFromFollowers: metric,
  viewsFromNonFollowers: metric,
  /** Loại bài có trung vị lượt xem cao nhất 7 ngày qua; lift = gấp bao nhiêu lần trừ 1 so với loại khác. */
  bestFormat: z
    .object({
      kind: z.enum(['reel', 'video', 'photo', 'link', 'text']),
      lift: z.number().nullable(),
    })
    .nullable(),
  published: z.number(),
  /** Bài trên trang trong khoảng đang xem (cả bài đăng tay), cũ → mới. */
  posts: z.array(pagePostMark),
  /** Bài nhiều lượt xem nhất trong khoảng. */
  best: pagePostMark.nullable(),
  /** Trung vị lượt xem theo loại bài trong 30 ngày, nhiều → ít. */
  kinds: z.array(
    z.object({
      kind: z.enum(['reel', 'video', 'photo', 'link', 'text']),
      median: z.number(),
      count: z.number(),
    }),
  ),
  /** Giờ các bài đã xếp trong 7 ngày tới. */
  upcoming: z.array(z.string()),
  queued: z.number(),
  failed: z.number(),
  nextAt: z.string().nullable(),
  /** Số ngày trong 7 ngày tới chưa có bài nào được xếp. */
  emptyDaysAhead: z.number(),
  syncedAt: z.string().nullable(),
  syncError: z.string().nullable(),
})

export const overviewPost = z.object({
  id: z.string(),
  pageId: z.string(),
  pageName: z.string(),
  createdTime: z.string(),
  message: z.string().nullable(),
  picture: z.string().nullable(),
  permalink: z.string().nullable(),
  kind: z.enum(['reel', 'video', 'photo', 'link', 'text']),
  views: z.number().nullable(),
  reactions: z.number(),
  comments: z.number(),
  shares: z.number(),
  /** Bài này do tool đăng (khớp fb_post_id). */
  byTool: z.boolean(),
})

/** Một dòng của bảng nội dung (popup chi tiết trang): đủ số liệu của bài. */
export const contentPost = overviewPost.extend({
  lengthSec: z.number().nullable(),
  viewers: z.number().nullable(),
  plays: z.number().nullable(),
  replays: z.number().nullable(),
  followsGained: z.number().nullable(),
  viewTimeMs: z.number().nullable(),
  avgWatchMs: z.number().nullable(),
  views3s: z.number().nullable(),
  views60s: z.number().nullable(),
  retention: z.array(z.number()).nullable(),
  /** Lượt xem chia theo người xem có/không theo dõi trang (theo lượt xem, không phải số người). */
  viewsFromFollowers: z.number().nullable(),
  viewsFromNonFollowers: z.number().nullable(),
  /** Lượt xem ≥3 giây theo nguồn Facebook trả: page_owned / shared. */
  viewsByDistribution: z.record(z.string(), z.number()).nullable(),
  /** Thời gian xem (ms) theo khoá tuổi-giới tính, vd "M.25-34". */
  viewTimeByAgeGender: z.record(z.string(), z.number()).nullable(),
  /** Thời gian xem (ms) theo mã quốc gia. */
  viewTimeByCountry: z.record(z.string(), z.number()).nullable(),
  /** Cảm xúc theo loại (like, love, haha, wow, sorry, anger…). */
  reactionsByType: z.record(z.string(), z.number()).nullable(),
  clicks: z.number().nullable(),
  /** Mốc lượt xem tool ghi theo thời gian (cũ → mới). */
  snapshots: z.array(
    z.object({
      at: z.string(),
      views: z.number().nullable(),
      viewers: z.number().nullable(),
    }),
  ),
  /** Ước tính lượt xem ≥ 3 giây / ≥ 1 phút (tool tự tính từ biểu đồ giữ chân). */
  est3s: z.number().nullable(),
  est60s: z.number().nullable(),
  /** Lượt xem ÷ trung vị lượt xem các bài cùng trang, cùng loại trong 30 ngày. */
  distribution: z.number().nullable(),
  updatedAt: z.string(),
})

export const contentDto = z.object({
  days: z.number(),
  pageId: z.string().nullable(),
  posts: z.array(contentPost),
})

export const overviewDto = z.object({
  days: z.number(),
  totals: z.object({
    views: metric,
    reach: metric,
    engagements: metric,
    followers: metric,
    published: metric,
  }),
  series: z.array(overviewDay),
  pages: z.array(overviewPage),
  topPosts: z.array(overviewPost),
  lastSyncAt: z.string().nullable(),
})

export type OverviewDto = z.infer<typeof overviewDto>
export type OverviewPage = z.infer<typeof overviewPage>
export type PagePostMark = z.infer<typeof pagePostMark>
export type OverviewPost = z.infer<typeof overviewPost>
export type OverviewDay = z.infer<typeof overviewDay>
export type ContentPost = z.infer<typeof contentPost>
export type ContentDto = z.infer<typeof contentDto>
