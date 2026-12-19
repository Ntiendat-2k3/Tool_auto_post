import type { GraphClient } from '../facebook/graph-client'
import { GraphError } from '../facebook/graph-error'

/** Cron 3 giờ một lần: số liệu Facebook cập nhật chậm, gọi dày hơn chỉ tốn hạn mức. */
export const INSIGHTS_SYNC_CRON = '15 */3 * * *'
/** Bài lấy lùi 60 ngày (kỳ dài nhất trên giao diện). */
const POST_DAYS = 60
/** Chỉ số trang lùi 120 ngày: kỳ 60 ngày và kỳ liền trước để so sánh. */
const PAGE_DAYS = 120
/** Facebook nhận tối đa ~90 ngày mỗi lần gọi chỉ số trang, nên chia cửa sổ 60 ngày. */
const WINDOW_DAYS = 60
/** Bài trẻ hơn mức này được ghi mốc lượt xem ở mỗi lần đồng bộ đầy đủ. */
const SNAPSHOT_DAYS = 7
/** Đồng bộ nhanh mỗi giờ: chỉ bài trong 48 giờ đầu. */
const RECENT_HOURS = 48
/** Phút 45 mỗi giờ: lệch lượt đồng bộ đầy đủ (phút 15). */
export const INSIGHTS_RECENT_CRON = '45 * * * *'
const PAGE_SIZE = 50
/** Chặn trên để một trang đăng quá dày không làm một lượt đồng bộ kéo dài vô hạn. */
const MAX_POSTS = 500

export type DailyRow = {
  pageId: string
  day: string
  followers?: number | null
  views?: number | null
  reach?: number | null
  engagements?: number | null
  newFollows?: number | null
  unfollows?: number | null
  /** Lượt xem video ≥3 giây (page_video_views). */
  views3s?: number | null
  /** Thời gian xem video (ms). */
  viewTimeMs?: number | null
  /** Lượt xem hết hoặc ≥30 giây (page_video_complete_views_30s). */
  views30s?: number | null
  /** Lượt xem (page_media_view) từ người theo dõi / chưa theo dõi trang. */
  viewsFromFollowers?: number | null
  viewsFromNonFollowers?: number | null
}

/** Một mốc lượt xem của bài, để vẽ "Lượt xem theo thời gian". */
export type SnapshotRow = {
  postId: string
  at: Date
  views: number | null
  viewers: number | null
}

export type PostKind = 'reel' | 'video' | 'photo' | 'link' | 'text'

export type VideoStats = {
  plays: number | null
  replays: number | null
  followsGained: number | null
  viewTimeMs: number | null
  avgWatchMs: number | null
  views3s: number | null
  views60s: number | null
  retention: number[] | null
}

export type PostRow = {
  id: string
  pageId: string
  createdTime: Date
  message: string | null
  picture: string | null
  permalink: string | null
  kind: PostKind
  videoId: string | null
  lengthSec: number | null
  views: number | null
  viewers: number | null
  reactions: number
  comments: number
  shares: number
  /** Lượt xem (post_media_view) chia theo người xem có theo dõi trang hay không. */
  viewsFromFollowers: number | null
  viewsFromNonFollowers: number | null
  /** Lượt xem ≥3 giây theo nguồn: page_owned / shared (post_video_views_by_distribution_type). */
  viewsByDistribution: Record<string, number> | null
  /** Thời gian xem (ms) theo khoá tuổi-giới tính Facebook trả, vd "M.25-34". */
  viewTimeByAgeGender: Record<string, number> | null
  /** Thời gian xem theo mã quốc gia. */
  viewTimeByCountry: Record<string, number> | null
  /** Cảm xúc theo loại: like, love, haha, wow, sorry, anger… (post_reactions_by_type_total). */
  reactionsByType: Record<string, number> | null
  /** Lượt click (post_clicks). */
  clicks: number | null
} & VideoStats

export type InsightsRepo = {
  upsertDaily(rows: DailyRow[]): Promise<void>
  upsertPosts(rows: PostRow[]): Promise<void>
  addSnapshots(rows: SnapshotRow[]): Promise<void>
  setSync(pageId: string, at: Date, error: string | null): Promise<void>
}

type DailyField =
  | 'followers'
  | 'views'
  | 'reach'
  | 'engagements'
  | 'newFollows'
  | 'unfollows'
  | 'views3s'
  | 'viewTimeMs'
  | 'views30s'

/**
 * Meta đổi tên chỉ số nhiều lần (impressions → views, fans → follows).
 * Thử lần lượt, tên nào được nhận thì dùng.
 */
const PAGE_METRICS: Record<DailyField, string[]> = {
  // Tổng follower cuối mỗi ngày: có lịch sử 30 ngày ngay lần đồng bộ đầu.
  followers: ['page_follows', 'page_fans'],
  views: ['page_media_view', 'page_impressions'],
  reach: ['page_total_media_view_unique', 'page_impressions_unique'],
  engagements: ['page_post_engagements'],
  newFollows: [
    'page_daily_follows_unique',
    'page_daily_follows',
    'page_fan_adds_unique',
  ],
  unfollows: ['page_daily_unfollows_unique', 'page_daily_unfollows'],
  views3s: ['page_video_views'],
  viewTimeMs: ['page_video_view_time'],
  views30s: ['page_video_complete_views_30s'],
}
/**
 * Chỉ số lấy kèm danh sách bài/video (field expansion: một lần gọi cho cả lô).
 * Một tên sai làm hỏng cả lần gọi, nên mỗi nhóm có bản dự phòng gồm tên đã
 * kiểm chứng; hết dự phòng thì lấy bài không kèm số liệu.
 */
const POST_INSIGHT_SETS = [
  [
    'post_media_view',
    'post_total_media_view_unique',
    'post_video_views',
    'post_video_views_by_distribution_type',
    'post_video_view_time_by_age_bucket_and_gender',
    'post_video_view_time_by_country_id',
    'post_reactions_by_type_total',
    'post_clicks',
    'post_video_views_60s_excludes_shorter',
  ],
  [
    'post_media_view',
    'post_total_media_view_unique',
    'post_video_views',
    'post_video_views_by_distribution_type',
    'post_video_view_time_by_age_bucket_and_gender',
    'post_video_view_time_by_country_id',
  ],
  ['post_media_view', 'post_total_media_view_unique'],
  ['post_impressions', 'post_impressions_unique'],
]
const VIDEO_INSIGHT_SETS = [
  [
    'blue_reels_play_count',
    'fb_reels_replay_count',
    'post_video_avg_time_watched',
    'post_video_view_time',
    'post_video_followers',
    'post_video_retention_graph',
    'total_video_views',
    'total_video_avg_time_watched',
    'total_video_view_total_time',
    'total_video_60s_excludes_shorter_views',
  ],
  [
    'blue_reels_play_count',
    'fb_reels_replay_count',
    'post_video_avg_time_watched',
    'post_video_view_time',
    'post_video_followers',
    'post_video_retention_graph',
  ],
]
/** Trường số liệu video ← các tên chỉ số theo thứ tự ưu tiên (reel trước, video thường sau). */
const VIDEO_FIELDS: Record<Exclude<keyof VideoStats, 'retention'>, string[]> = {
  plays: ['blue_reels_play_count', 'total_video_views'],
  replays: ['fb_reels_replay_count'],
  followsGained: ['post_video_followers'],
  viewTimeMs: ['post_video_view_time', 'total_video_view_total_time'],
  avgWatchMs: ['post_video_avg_time_watched', 'total_video_avg_time_watched'],
  views3s: ['total_video_views'],
  views60s: ['total_video_60s_excludes_shorter_views'],
}

type InsightsResponse = {
  data?: {
    name: string
    values?: { value: unknown; end_time?: string; is_from_followers?: string }[]
  }[]
}
type Insight = {
  name: string
  period?: string
  values?: { value: unknown; is_from_followers?: string }[]
}
type Paged<T> = {
  data?: T[]
  paging?: { cursors?: { after?: string }; next?: string }
}
type FbPost = {
  id: string
  message?: string
  created_time: string
  full_picture?: string
  permalink_url?: string
  status_type?: string
  attachments?: {
    data?: { media_type?: string; type?: string; target?: { id?: string } }[]
  }
  shares?: { count?: number }
  comments?: { summary?: { total_count?: number } }
  reactions?: { summary?: { total_count?: number } }
  insights?: { data?: Insight[] }
}
type FbVideo = {
  id: string
  length?: number
  created_time?: string
  video_insights?: { data?: Insight[] }
}

/** Giá trị trọn đời của một chỉ số (Facebook có thể trả kèm bản theo ngày). */
function lifetime(list: Insight[] | undefined, name: string): unknown {
  const all = (list ?? []).filter((i) => i.name === name)
  const pick = all.find((i) => i.period === 'lifetime') ?? all[0]
  return pick?.values?.[0]?.value
}

/** Chỉ giá trị trọn đời; không có bản lifetime thì null (không lấy nhầm số một ngày). */
function strictLifetime(list: Insight[] | undefined, name: string): unknown {
  return (list ?? []).find((i) => i.name === name && i.period === 'lifetime')
    ?.values?.[0]?.value
}

/** {"0":1,"1":0.8,...} → [1, 0.8, ...] theo thứ tự mốc. */
function retentionOf(v: unknown): number[] | null {
  if (!v || typeof v !== 'object') return null
  const pts = Object.entries(v as Record<string, unknown>)
    .map(([k, x]) => [Number(k), num(x)] as const)
    .filter(
      (e): e is readonly [number, number] =>
        Number.isFinite(e[0]) && e[1] !== null,
    )
    .sort((a, b) => a[0] - b[0])
  return pts.length ? pts.map((e) => e[1]) : null
}

function kindOf(
  p: FbPost,
  reelIds: Set<string>,
): { kind: PostKind; videoId: string | null } {
  const a = p.attachments?.data?.[0]
  const media = a?.media_type ?? ''
  if (media === 'video' || p.status_type === 'added_video') {
    const videoId = a?.target?.id ?? null
    return { kind: videoId && reelIds.has(videoId) ? 'reel' : 'video', videoId }
  }
  if (
    media === 'photo' ||
    media === 'album' ||
    p.status_type === 'added_photos'
  )
    return { kind: 'photo', videoId: null }
  if (media === 'link' || a?.type === 'share')
    return { kind: 'link', videoId: null }
  return { kind: 'text', videoId: null }
}

export function videoStatsOf(list: Insight[] | undefined): VideoStats {
  const out = {
    retention: retentionOf(lifetime(list, 'post_video_retention_graph')),
  } as VideoStats
  for (const [field, names] of Object.entries(VIDEO_FIELDS) as [
    keyof typeof VIDEO_FIELDS,
    string[],
  ][]) {
    out[field] = null
    for (const n of names) {
      const v = num(lifetime(list, n))
      if (v !== null) {
        out[field] = v
        break
      }
    }
  }
  return out
}

const EMPTY_VIDEO: VideoStats = {
  plays: null,
  replays: null,
  followsGained: null,
  viewTimeMs: null,
  avgWatchMs: null,
  views3s: null,
  views60s: null,
  retention: null,
}

const VN_OFFSET_MS = 7 * 3_600_000

/** Ngày (YYYY-MM-DD, giờ VN) mà một giá trị period=day thuộc về; end_time là cuối ngày. */
export function dayOf(endTime: string): string {
  const t = new Date(endTime).getTime() - 1000 + VN_OFFSET_MS
  return new Date(t).toISOString().slice(0, 10)
}

export function todayVn(now: Date): string {
  return new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10)
}

/** {"a":1,"b":2} → bản ghi số; rỗng hoặc sai kiểu ⇒ null (Facebook trả {} khi chưa đủ dữ liệu). */
function numMap(v: unknown): Record<string, number> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const out: Record<string, number> = {}
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const n = num(x)
    if (n !== null) out[k] = n
  }
  return Object.keys(out).length ? out : null
}

/** Lượt xem chia theo người theo dõi từ post_media_view breakdown is_from_followers. */
function followerSplit(list: Insight[] | undefined): {
  viewsFromFollowers: number | null
  viewsFromNonFollowers: number | null
} {
  const values = (list ?? []).find(
    (i) => i.name === 'post_media_view' && i.period === 'lifetime',
  )?.values
  const pick = (flag: string) => {
    const v = values?.find((x) => x.is_from_followers === flag)
    return v ? num(v.value) : null
  }
  return { viewsFromFollowers: pick('1'), viewsFromNonFollowers: pick('0') }
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** Lỗi phải dừng cả trang (token hỏng, bị giới hạn) chứ không thử chỉ số khác. */
function isFatal(e: unknown): boolean {
  return (
    e instanceof GraphError &&
    (e.kind === 'token' || e.kind === 'rate_limit' || e.kind === 'network')
  )
}

function describe(e: unknown): string {
  if (e instanceof GraphError) {
    if (e.kind === 'token') return 'Token hết hạn hoặc bị thu hồi'
    if (e.kind === 'rate_limit') return 'Facebook đang giới hạn số lần gọi'
    if (e.kind === 'permission')
      return 'Token thiếu quyền read_insights (nhập lại token có quyền này)'
    return e.fbMessage ?? e.message
  }
  return e instanceof Error ? e.message : String(e)
}

export function createInsightsSync(deps: {
  graph: GraphClient
  listPages: () => Promise<{ id: string; token: string }[]>
  repo: InsightsRepo
  now?: () => Date
  log?: (msg: string) => void
}) {
  const now = deps.now ?? (() => new Date())
  const log = deps.log ?? (() => {})
  // Ghi nhớ tên chỉ số dùng được để lượt sau không phải thử lại tên đã bị bỏ.
  const working = new Map<string, string>()

  async function firstWorking<T>(
    key: string,
    names: string[],
    call: (name: string) => Promise<T>,
    /** Chỉ thử tên kế tiếp khi lỗi này đúng (mặc định: mọi lỗi không nghiêm trọng). */
    fallbackOn: (e: unknown) => boolean = () => true,
  ): Promise<{ value: T | null; error: unknown }> {
    const known = working.get(key)
    const order = known ? [known, ...names.filter((n) => n !== known)] : names
    let lastError: unknown = null
    for (const name of order) {
      try {
        const value = await call(name)
        working.set(key, name)
        return { value, error: null }
      } catch (e) {
        if (isFatal(e) || !fallbackOn(e)) throw e
        lastError = e
      }
    }
    return { value: null, error: lastError }
  }

  /** Đọc hết các trang kết quả cho tới khi gặp mục cũ hơn mốc thời gian. */
  async function pageThrough<T extends { created_time?: string }>(
    path: string,
    params: Record<string, string>,
    token: string,
    sinceSec: number,
  ): Promise<T[]> {
    const out: T[] = []
    let after: string | undefined
    while (out.length < MAX_POSTS) {
      const res = await deps.graph.get<Paged<T>>(
        path,
        { ...params, limit: String(PAGE_SIZE), ...(after ? { after } : {}) },
        token,
      )
      const items = res.data ?? []
      let older = false
      for (const it of items) {
        const t = it.created_time
          ? Date.parse(it.created_time) / 1000
          : Number.POSITIVE_INFINITY
        if (t < sinceSec) older = true
        else out.push(it)
      }
      after = res.paging?.cursors?.after
      if (older || !res.paging?.next || !after || items.length === 0) break
    }
    return out
  }

  /** Thử lần lượt các bộ chỉ số; bộ đầu tiên được nhận thì dùng (và nhớ cho lượt sau). */
  async function withInsightSets<T>(
    key: string,
    sets: string[][],
    call: (metrics: string[] | null) => Promise<T>,
  ): Promise<T> {
    const names = [...sets.map((x) => x.join(',')), '']
    // Chỉ lùi về bộ chỉ số dự phòng khi Facebook từ chối tên chỉ số; lỗi tạm thời
    // (máy chủ, mã 1/2) thì bỏ lượt này, không nhớ nhầm bộ dự phòng và không ghi số thiếu.
    const { value, error } = await firstWorking(
      key,
      names,
      (n) => call(n ? n.split(',') : null),
      (e) =>
        !(e instanceof GraphError) ||
        (e.kind !== 'transient' && e.kind !== 'server'),
    )
    if (value === null) throw error
    return value
  }

  async function syncPosts(
    page: { id: string; token: string },
    sinceSec: number,
  ): Promise<PostRow[]> {
    const base =
      'id,message,created_time,full_picture,permalink_url,status_type,attachments{media_type,type,target},shares,comments.summary(true).limit(0),reactions.summary(true).limit(0)'
    const posts = await withInsightSets(
      `post:list:${page.id}`,
      POST_INSIGHT_SETS,
      (m) =>
        pageThrough<FbPost>(
          `/${page.id}/published_posts`,
          {
            fields: m
              ? `${base},insights.metric(${m.join(',')}){name,period,values}`
              : base,
            since: String(sinceSec),
          },
          page.token,
          sinceSec,
        ),
    )
    const postNames = (p: FbPost) => {
      const list = p.insights?.data
      const first = (names: string[]) => {
        for (const n of names) {
          const v = num(lifetime(list, n))
          if (v !== null) return v
        }
        return null
      }
      return {
        views: first(POST_INSIGHT_SETS.map((x) => x[0] as string)),
        viewers: first(POST_INSIGHT_SETS.map((x) => x[1] as string)),
      }
    }

    // Lượt xem theo người theo dõi: breakdown cần lần gọi riêng; lỗi thì bỏ qua.
    const split = new Map<string, ReturnType<typeof followerSplit>>()
    try {
      const rows = await pageThrough<FbPost>(
        `/${page.id}/published_posts`,
        {
          fields:
            'id,created_time,insights.metric(post_media_view).breakdown(is_from_followers){name,period,values}',
          since: String(sinceSec),
        },
        page.token,
        sinceSec,
      )
      for (const r of rows) split.set(r.id, followerSplit(r.insights?.data))
    } catch (e) {
      if (isFatal(e)) throw e
      log(
        `trang ${page.id}: không lấy được lượt xem theo người theo dõi: ${describe(e)}`,
      )
    }

    const hasVideo = posts.some((p) => kindOf(p, new Set()).videoId)
    const videos = new Map<string, FbVideo>()
    const reelIds = new Set<string>()
    if (hasVideo) {
      // Video cũ hơn mốc vẫn có thể gắn với bài mới (hiếm), nên lùi thêm 1 ngày.
      const vids = await withInsightSets(
        `video:list:${page.id}`,
        VIDEO_INSIGHT_SETS,
        (m) =>
          pageThrough<FbVideo>(
            `/${page.id}/videos`,
            {
              fields: m
                ? `id,length,created_time,video_insights.metric(${m.join(',')}){name,period,values}`
                : 'id,length,created_time',
            },
            page.token,
            sinceSec - 86_400,
          ),
      )
      for (const v of vids) videos.set(v.id, v)
      try {
        const reels = await pageThrough<{ id: string; created_time?: string }>(
          `/${page.id}/video_reels`,
          { fields: 'id,created_time' },
          page.token,
          sinceSec - 86_400,
        )
        for (const x of reels) reelIds.add(x.id)
      } catch (e) {
        if (isFatal(e)) throw e
      }
    }

    return posts.map((p) => {
      const { kind, videoId } = kindOf(p, reelIds)
      const v = videoId ? videos.get(videoId) : undefined
      // Chỉ số post_video_* chỉ có nghĩa với bài video/reel (kể cả khi thiếu mã video).
      const list =
        kind === 'reel' || kind === 'video' ? p.insights?.data : undefined
      const video = v ? videoStatsOf(v.video_insights?.data) : EMPTY_VIDEO
      return {
        id: p.id,
        pageId: page.id,
        createdTime: new Date(p.created_time),
        message: p.message ?? null,
        picture: p.full_picture ?? null,
        permalink: p.permalink_url ?? null,
        kind,
        videoId,
        lengthSec: num(v?.length),
        ...postNames(p),
        reactions: p.reactions?.summary?.total_count ?? 0,
        comments: p.comments?.summary?.total_count ?? 0,
        shares: p.shares?.count ?? 0,
        ...video,
        // Xem ≥3 giây cấp bài trả cho cả reel; total_video_views cấp video thì không.
        views3s: num(strictLifetime(list, 'post_video_views')) ?? video.views3s,
        ...(split.get(p.id) ?? {
          viewsFromFollowers: null,
          viewsFromNonFollowers: null,
        }),
        viewsByDistribution: numMap(
          strictLifetime(list, 'post_video_views_by_distribution_type'),
        ),
        viewTimeByAgeGender: numMap(
          strictLifetime(list, 'post_video_view_time_by_age_bucket_and_gender'),
        ),
        viewTimeByCountry: numMap(
          strictLifetime(list, 'post_video_view_time_by_country_id'),
        ),
        // Xem ≥1 phút cấp bài có cho cả reel (cấp video thì reel trả rỗng).
        views60s:
          num(strictLifetime(list, 'post_video_views_60s_excludes_shorter')) ??
          video.views60s,
        reactionsByType: numMap(
          strictLifetime(p.insights?.data, 'post_reactions_by_type_total'),
        ),
        clicks: num(strictLifetime(p.insights?.data, 'post_clicks')),
      }
    })
  }

  async function syncPage(page: { id: string; token: string }) {
    const at = now()
    const until = Math.floor(at.getTime() / 1000)
    const windows: [number, number][] = []
    for (let end = until; end > until - PAGE_DAYS * 86_400; ) {
      const start = Math.max(
        end - WINDOW_DAYS * 86_400,
        until - PAGE_DAYS * 86_400,
      )
      windows.push([start, end])
      end = start
    }
    const byDay = new Map<string, DailyRow>()
    const row = (day: string) => {
      let r = byDay.get(day)
      if (!r) {
        r = { pageId: page.id, day }
        byDay.set(day, r)
      }
      return r
    }
    const problems: string[] = []
    let gotValues = false

    const info = await deps.graph.get<{ followers_count?: number }>(
      `/${page.id}`,
      { fields: 'followers_count' },
      page.token,
    )
    for (const [since, wEnd] of windows) {
      for (const field of Object.keys(PAGE_METRICS) as DailyField[]) {
        const { value, error } = await firstWorking(
          `page:${field}`,
          PAGE_METRICS[field],
          (metric) =>
            deps.graph.get<InsightsResponse>(
              `/${page.id}/insights`,
              {
                metric,
                period: 'day',
                since: String(since),
                until: String(wEnd),
              },
              page.token,
            ),
        )
        if (!value) {
          problems.push(describe(error))
          continue
        }
        for (const v of value.data?.[0]?.values ?? []) {
          if (v.end_time) {
            row(dayOf(v.end_time))[field] = num(v.value)
            gotValues = true
          }
        }
      }
      // Lượt xem từ người theo dõi / chưa theo dõi: breakdown is_from_followers.
      try {
        const res = await deps.graph.get<InsightsResponse>(
          `/${page.id}/insights`,
          {
            metric: 'page_media_view',
            period: 'day',
            breakdown: 'is_from_followers',
            since: String(since),
            until: String(wEnd),
          },
          page.token,
        )
        for (const v of res.data?.[0]?.values ?? []) {
          if (!v.end_time) continue
          const field =
            v.is_from_followers === '1'
              ? 'viewsFromFollowers'
              : v.is_from_followers === '0'
                ? 'viewsFromNonFollowers'
                : null
          if (field) row(dayOf(v.end_time))[field] = num(v.value)
        }
      } catch (e) {
        if (isFatal(e)) throw e
        // Chỉ ghi log: thiếu phần chia theo dõi không làm hỏng các số khác của trang.
        log(
          `trang ${page.id}: không lấy được lượt xem theo người theo dõi: ${describe(e)}`,
        )
      }
    }
    if (!gotValues && problems.length === 0)
      problems.push(
        'Facebook chưa có số liệu cho trang này (trang còn ít người theo dõi, hoặc token thiếu quyền read_insights)',
      )
    // Số follower hiện tại chính xác hơn số theo ngày (Facebook chốt chậm).
    const current = num(info.followers_count)
    if (current !== null) row(todayVn(at)).followers = current
    await deps.repo.upsertDaily([...byDay.values()])

    const rows = await syncPosts(page, until - POST_DAYS * 86_400)
    await deps.repo.upsertPosts(rows)
    await deps.repo.addSnapshots(
      rows
        .filter(
          (r) =>
            at.getTime() - r.createdTime.getTime() <=
            SNAPSHOT_DAYS * 86_400_000,
        )
        .map((r) => ({ postId: r.id, at, views: r.views, viewers: r.viewers })),
    )
    const error = problems.length ? [...new Set(problems)].join('; ') : null
    await deps.repo.setSync(page.id, at, error)
  }

  let running: Promise<void> | null = null
  /** Đồng bộ mọi trang; lỗi một trang không chặn trang khác. Gọi trùng thì dùng lượt đang chạy. */
  function run(): Promise<void> {
    running ??= (async () => {
      try {
        for (const page of await deps.listPages()) {
          try {
            await syncPage(page)
          } catch (e) {
            log(`trang ${page.id}: ${describe(e)}`)
            await deps.repo.setSync(page.id, now(), describe(e))
          }
        }
      } finally {
        running = null
      }
    })()
    return running
  }

  /** Mỗi giờ: ghi mốc lượt xem cho bài trong 48 giờ đầu (một lần gọi danh sách bài mỗi trang). */
  async function runRecent(): Promise<void> {
    for (const page of await deps.listPages()) {
      try {
        const at = now()
        const since = Math.floor(at.getTime() / 1000) - RECENT_HOURS * 3600
        const posts = await pageThrough<FbPost>(
          `/${page.id}/published_posts`,
          {
            fields:
              'id,created_time,insights.metric(post_media_view,post_total_media_view_unique){name,period,values}',
            since: String(since),
          },
          page.token,
          since,
        )
        await deps.repo.addSnapshots(
          posts.map((p) => ({
            postId: p.id,
            at,
            views: num(strictLifetime(p.insights?.data, 'post_media_view')),
            viewers: num(
              strictLifetime(p.insights?.data, 'post_total_media_view_unique'),
            ),
          })),
        )
      } catch (e) {
        log(`trang ${page.id} (mốc lượt xem): ${describe(e)}`)
      }
    }
  }

  return { run, runRecent }
}
