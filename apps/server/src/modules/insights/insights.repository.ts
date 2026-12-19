import type { ContentDto, OverviewDto, OverviewPage } from '@tap/shared'
import { and, eq, gte, inArray, isNull, max, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import type { createDb } from '../../db/client'
import {
  fbPostSnapshots,
  fbPostStats,
  pageStatsDaily,
  pageStatsSync,
  pages,
  postTargets,
} from '../../db/schema'
import { distributionOf, estimateViewsAtLeast, median } from './derived-metrics'
import { type InsightsRepo, todayVn } from './insights.sync'

type Db = ReturnType<typeof createDb>['db']

const DAY_MS = 86_400_000
const ACTIVE_QUEUE = ['queued', 'scheduled_on_fb'] as const

/** Cộng ngày cho chuỗi YYYY-MM-DD. */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS)
    .toISOString()
    .slice(0, 10)
}

/** Ngày gần nhất Facebook đã chốt số (nhãn ngày như dayOf). */
export function closedDay(now: Date): string {
  return new Date(now.getTime() - 8 * 3_600_000).toISOString().slice(0, 10)
}

function vnDay(d: Date): string {
  return todayVn(d)
}

/** Bài có khớp một bài tool đã đăng (fb_post_id lưu dạng id ngắn hoặc pageId_id). */
const byToolSql = sql<boolean>`exists (select 1 from post_targets pt where pt.fb_post_id = "fb_post_stats"."id" or "fb_post_stats"."id" like '%\\_' || pt.fb_post_id)`

function sumOrNull(xs: (number | null | undefined)[]): number | null {
  let total: number | null = null
  for (const x of xs) if (x != null) total = (total ?? 0) + x
  return total
}

/** coalesce(giá trị mới, giá trị cũ) cho một cột khi upsert. */
const keep = (col: AnyPgColumn) =>
  sql`coalesce(excluded.${sql.identifier(col.name)}, ${col})`

export function createInsightsRepository(db: Db): InsightsRepo & {
  overview(days: number, now: Date): Promise<OverviewDto>
  content(days: number, pageId: string | null, now: Date): Promise<ContentDto>
  activePageIds(): Promise<string[]>
} {
  return {
    async upsertDaily(rows) {
      for (const r of rows) {
        // Chỉ ghi cột có giá trị lần này, giữ cột đã có (vd follower chụp sáng nay).
        const set: Record<string, unknown> = { updatedAt: new Date() }
        for (const k of [
          'followers',
          'views',
          'reach',
          'engagements',
          'newFollows',
          'unfollows',
          'views3s',
          'viewTimeMs',
          'views30s',
          'viewsFromFollowers',
          'viewsFromNonFollowers',
        ] as const) {
          if (r[k] !== undefined) set[k] = r[k]
        }
        await db
          .insert(pageStatsDaily)
          .values({ ...r, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: [pageStatsDaily.pageId, pageStatsDaily.day],
            set,
          })
      }
    },

    async upsertPosts(rows) {
      for (const r of rows) {
        const { id: _id, ...rest } = r
        await db
          .insert(fbPostStats)
          .values({ ...r, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: fbPostStats.id,
            set: {
              ...rest,
              // Số chia nhỏ: lần đồng bộ không lấy được (null) thì giữ số đã lưu.
              viewsFromFollowers: keep(fbPostStats.viewsFromFollowers),
              viewsFromNonFollowers: keep(fbPostStats.viewsFromNonFollowers),
              viewsByDistribution: keep(fbPostStats.viewsByDistribution),
              viewTimeByAgeGender: keep(fbPostStats.viewTimeByAgeGender),
              viewTimeByCountry: keep(fbPostStats.viewTimeByCountry),
              reactionsByType: keep(fbPostStats.reactionsByType),
              views3s: keep(fbPostStats.views3s),
              views60s: keep(fbPostStats.views60s),
              clicks: keep(fbPostStats.clicks),
              updatedAt: new Date(),
            },
          })
      }
    },

    async addSnapshots(rows) {
      if (rows.length === 0) return
      // Bài chưa có trong fb_post_stats (đồng bộ nhanh gặp bài mới) thì bỏ qua, chờ lượt đầy đủ.
      const known = await db
        .select({ id: fbPostStats.id })
        .from(fbPostStats)
        .where(inArray(fbPostStats.id, [...new Set(rows.map((r) => r.postId))]))
      const ids = new Set(known.map((k) => k.id))
      const keepRows = rows.filter((r) => ids.has(r.postId))
      if (keepRows.length === 0) return
      await db.insert(fbPostSnapshots).values(keepRows).onConflictDoNothing()
    },

    async setSync(pageId, at, error) {
      await db
        .insert(pageStatsSync)
        .values({ pageId, syncedAt: at, error })
        .onConflictDoUpdate({
          target: pageStatsSync.pageId,
          set: { syncedAt: at, error },
        })
    },

    async activePageIds() {
      const rows = await db
        .select({ id: pages.id })
        .from(pages)
        .where(isNull(pages.removedAt))
      return rows.map((r) => r.id)
    },

    async content(days, pageId, now) {
      // Cùng mốc đầu kỳ với overview (ngày đã chốt), lấy bài tới hiện tại.
      const start = addDays(closedDay(now), -(days - 1))
      const rows = await db
        .select({
          post: fbPostStats,
          pageName: pages.name,
          byTool: byToolSql,
        })
        .from(fbPostStats)
        .innerJoin(pages, eq(pages.id, fbPostStats.pageId))
        .where(
          and(
            isNull(pages.removedAt),
            pageId ? eq(fbPostStats.pageId, pageId) : undefined,
            gte(
              fbPostStats.createdTime,
              new Date(Date.parse(`${start}T00:00:00+07:00`)),
            ),
          ),
        )
        .orderBy(sql`${fbPostStats.createdTime} desc`)
      // Mốc so sánh phân phối luôn là 30 ngày, không phụ thuộc khoảng đang xem.
      const peers = await db
        .select({
          pageId: fbPostStats.pageId,
          kind: fbPostStats.kind,
          views: fbPostStats.views,
        })
        .from(fbPostStats)
        .innerJoin(pages, eq(pages.id, fbPostStats.pageId))
        .where(
          and(
            isNull(pages.removedAt),
            pageId ? eq(fbPostStats.pageId, pageId) : undefined,
            gte(fbPostStats.createdTime, new Date(now.getTime() - 30 * DAY_MS)),
          ),
        )
      const dist = distributionOf(
        rows.map((x) => x.post),
        peers,
      )
      const snapRows = rows.length
        ? await db
            .select()
            .from(fbPostSnapshots)
            .where(
              inArray(
                fbPostSnapshots.postId,
                rows.map((x) => x.post.id),
              ),
            )
            .orderBy(fbPostSnapshots.at)
        : []
      const snapsOf = new Map<
        string,
        ContentDto['posts'][number]['snapshots']
      >()
      for (const sn of snapRows)
        snapsOf.set(sn.postId, [
          ...(snapsOf.get(sn.postId) ?? []),
          { at: sn.at.toISOString(), views: sn.views, viewers: sn.viewers },
        ])
      return {
        days,
        pageId,
        posts: rows.map(({ post, pageName, byTool }) => ({
          id: post.id,
          pageId: post.pageId,
          pageName,
          createdTime: post.createdTime.toISOString(),
          message: post.message,
          picture: post.picture,
          permalink: post.permalink,
          kind: post.kind as ContentDto['posts'][number]['kind'],
          views: post.views,
          viewers: post.viewers,
          reactions: post.reactions,
          comments: post.comments,
          shares: post.shares,
          byTool: Boolean(byTool),
          lengthSec: post.lengthSec,
          plays: post.plays,
          replays: post.replays,
          followsGained: post.followsGained,
          viewTimeMs: post.viewTimeMs,
          avgWatchMs: post.avgWatchMs,
          views3s: post.views3s,
          views60s: post.views60s,
          retention: post.retention,
          viewsFromFollowers: post.viewsFromFollowers,
          viewsFromNonFollowers: post.viewsFromNonFollowers,
          viewsByDistribution: post.viewsByDistribution,
          viewTimeByAgeGender: post.viewTimeByAgeGender,
          viewTimeByCountry: post.viewTimeByCountry,
          reactionsByType: post.reactionsByType,
          clicks: post.clicks,
          snapshots: snapsOf.get(post.id) ?? [],
          est3s: estimateViewsAtLeast(
            post.plays,
            post.retention,
            post.lengthSec,
            3,
          ),
          est60s: estimateViewsAtLeast(
            post.plays,
            post.retention,
            post.lengthSec,
            60,
          ),
          distribution: dist.get(post) ?? null,
          updatedAt: post.updatedAt.toISOString(),
        })),
      }
    },

    async overview(days, now) {
      const today = vnDay(now)
      // Như app Facebook, kỳ kết thúc ở ngày Facebook đã chốt: số ngày nhãn X (theo dayOf)
      // có end_time X 07:00/08:00 UTC, nên trước 08:00 UTC (15h VN) ngày gần nhất là hôm qua.
      const end = closedDay(now)
      const start = addDays(end, -(days - 1))
      const prevStart = addDays(start, -days)
      const dayList = Array.from({ length: days }, (_, i) => addDays(start, i))

      const pageRows = await db
        .select({
          id: pages.id,
          name: pages.name,
          pictureUrl: pages.pictureUrl,
          status: pages.status,
          publishMode: pages.publishMode,
          syncedAt: pageStatsSync.syncedAt,
          syncError: pageStatsSync.error,
        })
        .from(pages)
        .leftJoin(pageStatsSync, eq(pageStatsSync.pageId, pages.id))
        .where(isNull(pages.removedAt))
        .orderBy(pages.name)
      const ids = pageRows.map((p) => p.id)
      const empty: OverviewDto = {
        days,
        totals: {
          views: { value: null, previous: null },
          reach: { value: null, previous: null },
          engagements: { value: null, previous: null },
          followers: { value: null, previous: null },
          published: { value: 0, previous: 0 },
        },
        series: dayList.map((day) => ({
          day,
          views: null,
          engagements: null,
          followers: null,
          published: 0,
        })),
        pages: [],
        topPosts: [],
        lastSyncAt: null,
      }
      if (ids.length === 0) return empty

      const stats = await db
        .select()
        .from(pageStatsDaily)
        .where(
          and(
            inArray(pageStatsDaily.pageId, ids),
            gte(pageStatsDaily.day, prevStart),
          ),
        )
      const statsOf = new Map<string, Map<string, (typeof stats)[number]>>()
      for (const s of stats) {
        let m = statsOf.get(s.pageId)
        if (!m) {
          m = new Map()
          statsOf.set(s.pageId, m)
        }
        m.set(s.day, s)
      }
      const inRange = (d: string, a: string, b: string) => d >= a && d <= b
      const prevEnd = addDays(start, -1)

      // Bài tool đã đăng (theo ngày VN) trong cả hai khoảng.
      const published = await db
        .select({
          pageId: postTargets.pageId,
          day: sql<string>`to_char(${postTargets.publishedAt} at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`,
          n: sql<number>`count(*)::int`,
        })
        .from(postTargets)
        .where(
          and(
            inArray(postTargets.pageId, ids),
            eq(postTargets.status, 'published'),
            gte(
              postTargets.publishedAt,
              new Date(Date.parse(`${prevStart}T00:00:00+07:00`)),
            ),
          ),
        )
        .groupBy(postTargets.pageId, sql`2`)

      const queue = await db
        .select({
          pageId: postTargets.pageId,
          status: postTargets.status,
          scheduledAt: postTargets.scheduledAt,
        })
        .from(postTargets)
        .where(
          and(
            inArray(postTargets.pageId, ids),
            inArray(postTargets.status, [...ACTIVE_QUEUE, 'failed']),
            isNull(postTargets.removedFromQueueAt),
          ),
        )

      // Bài 30 ngày (hoặc cả khoảng nếu dài hơn): đánh dấu trên biểu đồ, bài tốt nhất, loại bài.
      const postsFrom = new Date(
        Math.min(
          Date.parse(`${start}T00:00:00+07:00`),
          now.getTime() - 30 * DAY_MS,
        ),
      )
      const allPosts = await db
        .select({
          id: fbPostStats.id,
          pageId: fbPostStats.pageId,
          createdTime: fbPostStats.createdTime,
          kind: fbPostStats.kind,
          views: fbPostStats.views,
          message: fbPostStats.message,
          picture: fbPostStats.picture,
          permalink: fbPostStats.permalink,
          byTool: byToolSql,
        })
        .from(fbPostStats)
        .where(
          and(
            inArray(fbPostStats.pageId, ids),
            gte(fbPostStats.createdTime, postsFrom),
          ),
        )
        .orderBy(fbPostStats.createdTime)
      const last30 = allPosts.filter(
        (x) => x.createdTime.getTime() >= now.getTime() - 30 * DAY_MS,
      )
      const dist = distributionOf(allPosts, last30)
      const startMs = Date.parse(`${start}T00:00:00+07:00`)
      type Kind = OverviewPage['kinds'][number]['kind']
      const mark = (x: (typeof allPosts)[number]) => ({
        id: x.id,
        createdTime: x.createdTime.toISOString(),
        byTool: Boolean(x.byTool),
        kind: x.kind as Kind,
        views: x.views,
        message: x.message ? x.message.slice(0, 160) : null,
        picture: x.picture,
        permalink: x.permalink,
        distribution: dist.get(x) ?? null,
      })

      const pageDtos: OverviewPage[] = pageRows.map((p) => {
        const m = statsOf.get(p.id) ?? new Map()
        const valuesIn = (
          field:
            | 'views'
            | 'engagements'
            | 'followers'
            | 'newFollows'
            | 'reach'
            | 'unfollows'
            | 'views3s'
            | 'viewTimeMs'
            | 'views30s'
            | 'viewsFromFollowers'
            | 'viewsFromNonFollowers',
          a: string,
          b: string,
        ) =>
          [...m.values()]
            .filter((s) => inRange(s.day, a, b))
            .sort((x, y) => (x.day < y.day ? -1 : 1))
            .map((s) => s[field])
        const lastNonNull = (xs: (number | null)[]) =>
          [...xs].reverse().find((x) => x != null) ?? null
        const firstNonNull = (xs: (number | null)[]) =>
          xs.find((x) => x != null) ?? null
        const both = (f: Parameters<typeof valuesIn>[0]) => ({
          value: sumOrNull(valuesIn(f, start, end)),
          previous: sumOrNull(valuesIn(f, prevStart, prevEnd)),
        })
        const fNow = lastNonNull(valuesIn('followers', start, today))
        const fPrev =
          lastNonNull(valuesIn('followers', prevStart, prevEnd)) ??
          firstNonNull(valuesIn('followers', start, today))
        const pub = published.filter((x) => x.pageId === p.id)
        const mine = queue.filter((q) => q.pageId === p.id)
        const inRangePosts = allPosts.filter(
          (x) => x.pageId === p.id && x.createdTime.getTime() >= startMs,
        )
        const upcoming = mine
          .filter(
            (q) =>
              (ACTIVE_QUEUE as readonly string[]).includes(q.status) &&
              q.scheduledAt > now,
          )
          .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime())
        const aheadDays = new Set(upcoming.map((q) => vnDay(q.scheduledAt)))
        let emptyAhead = 0
        for (let i = 1; i <= 7; i++)
          if (!aheadDays.has(addDays(today, i))) emptyAhead++
        return {
          id: p.id,
          name: p.name,
          pictureUrl: p.pictureUrl,
          status: p.status,
          publishMode: p.publishMode,
          followers: fNow,
          followersChange: fNow != null && fPrev != null ? fNow - fPrev : null,
          views: {
            value: sumOrNull(valuesIn('views', start, end)),
            previous: sumOrNull(valuesIn('views', prevStart, prevEnd)),
          },
          reach: {
            value: sumOrNull(valuesIn('reach', start, end)),
            previous: sumOrNull(valuesIn('reach', prevStart, prevEnd)),
          },
          engagements: {
            value: sumOrNull(valuesIn('engagements', start, end)),
            previous: sumOrNull(valuesIn('engagements', prevStart, prevEnd)),
          },
          viewsSeries: dayList.map((d) => m.get(d)?.views ?? null),
          newFollows: {
            value: sumOrNull(valuesIn('newFollows', start, end)),
            previous: sumOrNull(valuesIn('newFollows', prevStart, prevEnd)),
          },
          unfollows: {
            value: sumOrNull(valuesIn('unfollows', start, end)),
            previous: sumOrNull(valuesIn('unfollows', prevStart, prevEnd)),
          },
          followsSeries: dayList.map((d) => m.get(d)?.newFollows ?? null),
          unfollowsSeries: dayList.map((d) => m.get(d)?.unfollows ?? null),
          views3s: both('views3s'),
          viewTimeMs: both('viewTimeMs'),
          views30s: both('views30s'),
          viewsFromFollowers: both('viewsFromFollowers'),
          viewsFromNonFollowers: both('viewsFromNonFollowers'),
          views3sSeries: dayList.map((d) => m.get(d)?.views3s ?? null),
          viewTimeSeries: dayList.map((d) => m.get(d)?.viewTimeMs ?? null),
          views30sSeries: dayList.map((d) => m.get(d)?.views30s ?? null),
          bestFormat: (() => {
            const weekAgo = now.getTime() - 7 * DAY_MS
            const recent = allPosts.filter(
              (x) =>
                x.pageId === p.id &&
                x.views != null &&
                x.createdTime.getTime() >= weekAgo,
            )
            const by = new Map<Kind, number[]>()
            for (const x of recent)
              by.set(x.kind as Kind, [
                ...(by.get(x.kind as Kind) ?? []),
                x.views ?? 0,
              ])
            if (by.size < 2) return null
            const [kind] = [...by.entries()].sort(
              (a, b) => (median(b[1]) ?? 0) - (median(a[1]) ?? 0),
            )[0] as [Kind, number[]]
            const best = median(by.get(kind) ?? []) ?? 0
            const others =
              median(
                recent.filter((x) => x.kind !== kind).map((x) => x.views ?? 0),
              ) ?? 0
            return { kind, lift: others > 0 ? (best - others) / others : null }
          })(),
          published: pub
            .filter((x) => inRange(x.day, start, today))
            .reduce((a, x) => a + x.n, 0),
          posts: inRangePosts.map(mark),
          best: (() => {
            const top = [...inRangePosts]
              .filter((x) => x.views != null)
              .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0]
            return top ? mark(top) : null
          })(),
          kinds: (() => {
            const by = new Map<Kind, number[]>()
            for (const x of last30.filter((y) => y.pageId === p.id)) {
              if (x.views == null) continue
              const k = x.kind as Kind
              by.set(k, [...(by.get(k) ?? []), x.views])
            }
            return [...by.entries()]
              .map(([kind, v]) => ({
                kind,
                median: median(v) ?? 0,
                count: v.length,
              }))
              .sort((a, b) => b.median - a.median)
          })(),
          upcoming: upcoming
            .filter((q) => q.scheduledAt.getTime() < now.getTime() + 8 * DAY_MS)
            .slice(0, 40)
            .map((q) => q.scheduledAt.toISOString()),
          queued: mine.filter((q) =>
            (ACTIVE_QUEUE as readonly string[]).includes(q.status),
          ).length,
          failed: mine.filter((q) => q.status === 'failed').length,
          nextAt: upcoming[0]?.scheduledAt.toISOString() ?? null,
          emptyDaysAhead: emptyAhead,
          syncedAt: p.syncedAt?.toISOString() ?? null,
          syncError: p.syncError,
        }
      })

      const total = (
        field: 'views' | 'reach' | 'engagements',
        a: string,
        b: string,
      ) =>
        sumOrNull(
          stats.filter((s) => inRange(s.day, a, b)).map((s) => s[field]),
        )

      // Follower theo ngày: mang số gần nhất của từng trang sang ngày chưa có số.
      const carry = new Map<string, number | null>()
      const series = dayList.map((day) => {
        const daily = stats.filter((s) => s.day === day)
        for (const id of ids) {
          const f = daily.find((s) => s.pageId === id)?.followers
          if (f != null) carry.set(id, f)
        }
        return {
          day,
          views: sumOrNull(daily.map((s) => s.views)),
          engagements: sumOrNull(daily.map((s) => s.engagements)),
          followers: sumOrNull([...carry.values()]),
          published: published
            .filter((x) => x.day === day)
            .reduce((a, x) => a + x.n, 0),
        }
      })

      const posts = await db
        .select({
          id: fbPostStats.id,
          pageId: fbPostStats.pageId,
          pageName: pages.name,
          createdTime: fbPostStats.createdTime,
          message: fbPostStats.message,
          picture: fbPostStats.picture,
          permalink: fbPostStats.permalink,
          views: fbPostStats.views,
          reactions: fbPostStats.reactions,
          comments: fbPostStats.comments,
          shares: fbPostStats.shares,
          kind: fbPostStats.kind,
          byTool: byToolSql,
        })
        .from(fbPostStats)
        .innerJoin(pages, eq(pages.id, fbPostStats.pageId))
        .where(
          and(
            inArray(fbPostStats.pageId, ids),
            gte(
              fbPostStats.createdTime,
              new Date(Date.parse(`${start}T00:00:00+07:00`)),
            ),
          ),
        )
        .orderBy(
          sql`${fbPostStats.views} desc nulls last`,
          sql`${fbPostStats.reactions} + ${fbPostStats.comments} + ${fbPostStats.shares} desc`,
        )
        .limit(12)

      const [sync] = await db
        .select({ at: max(pageStatsSync.syncedAt) })
        .from(pageStatsSync)
        .where(inArray(pageStatsSync.pageId, ids))

      const pubIn = (a: string, b: string) =>
        published
          .filter((x) => inRange(x.day, a, b))
          .reduce((s, x) => s + x.n, 0)

      return {
        days,
        totals: {
          views: {
            value: total('views', start, end),
            previous: total('views', prevStart, prevEnd),
          },
          reach: {
            value: total('reach', start, end),
            previous: total('reach', prevStart, prevEnd),
          },
          engagements: {
            value: total('engagements', start, end),
            previous: total('engagements', prevStart, prevEnd),
          },
          followers: {
            value: sumOrNull(pageDtos.map((p) => p.followers)),
            previous: sumOrNull(
              pageDtos.map((p) =>
                p.followers != null && p.followersChange != null
                  ? p.followers - p.followersChange
                  : null,
              ),
            ),
          },
          published: {
            value: pubIn(start, today),
            previous: pubIn(prevStart, prevEnd),
          },
        },
        series,
        pages: pageDtos,
        topPosts: posts.map((x) => ({
          ...x,
          kind: x.kind as OverviewDto['topPosts'][number]['kind'],
          createdTime: x.createdTime.toISOString(),
          byTool: Boolean(x.byTool),
        })),
        lastSyncAt: sync?.at ? new Date(sync.at).toISOString() : null,
      }
    },
  }
}
