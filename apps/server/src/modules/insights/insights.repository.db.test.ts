import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import {
  fbPostSnapshots,
  fbPostStats,
  pageStatsDaily,
  pages,
} from '../../db/schema'
import { createInsightsRepository } from './insights.repository'
import type { PostRow } from './insights.sync'

const envFile = resolve(import.meta.dirname, '../../../../../.env')
if (!process.env.DATABASE_URL && existsSync(envFile)) {
  process.loadEnvFile(envFile)
}

async function reachable(): Promise<boolean> {
  if (!process.env.DATABASE_URL) return false
  const { pool } = createDb(process.env.DATABASE_URL)
  try {
    await pool.query('select 1')
    return true
  } catch {
    return false
  } finally {
    await pool.end().catch(() => {})
  }
}

const up = await reachable()
type Db = ReturnType<typeof createDb>['db']
class Rollback extends Error {}

const row = (over: Partial<PostRow>): PostRow => ({
  id: 'pg_ins_1',
  pageId: 'pg_ins',
  createdTime: new Date('2026-12-17T03:00:00Z'),
  message: null,
  picture: null,
  permalink: null,
  kind: 'reel',
  videoId: 'v1',
  lengthSec: 15,
  views: 100,
  viewers: 50,
  reactions: 0,
  comments: 0,
  shares: 0,
  plays: null,
  replays: null,
  followsGained: null,
  viewTimeMs: null,
  avgWatchMs: null,
  views3s: 40,
  views60s: null,
  retention: null,
  viewsFromFollowers: 91,
  viewsFromNonFollowers: 9,
  viewsByDistribution: { page_owned: 40 },
  viewTimeByAgeGender: { 'M.25-34': 1000 },
  viewTimeByCountry: { VN: 1000 },
  reactionsByType: { like: 1 },
  clicks: 2,
  ...over,
})

describe.skipIf(!up)('insights repository (Postgres, luôn rollback)', () => {
  const ctx = createDb(process.env.DATABASE_URL ?? '')
  afterAll(() => ctx.pool.end())

  it('lần đồng bộ không lấy được số chia nhỏ thì giữ số đã lưu', async () => {
    try {
      await ctx.db.transaction(async (tx) => {
        const db = tx as unknown as Db
        await db.insert(pages).values({ id: 'pg_ins', name: 'Trang' })
        const repo = createInsightsRepository(db)
        await repo.upsertPosts([row({})])
        await repo.upsertPosts([
          row({
            views: 120,
            viewsFromFollowers: null,
            viewsFromNonFollowers: null,
            viewsByDistribution: null,
            viewTimeByAgeGender: null,
            viewTimeByCountry: null,
            reactionsByType: null,
            clicks: null,
          }),
        ])
        const at = new Date('2026-12-19T03:00:00Z')
        await repo.addSnapshots([
          { postId: 'pg_ins_1', at, views: 10, viewers: 1 },
          // Bài chưa có trong fb_post_stats: bỏ qua, không lỗi khoá ngoại.
          { postId: 'pg_ins_khong_co', at, views: 1, viewers: 1 },
        ])
        // Trùng mốc: không lỗi khoá chính.
        await repo.addSnapshots([
          { postId: 'pg_ins_1', at, views: 11, viewers: 1 },
        ])
        const snaps = await db.select().from(fbPostSnapshots)
        expect(snaps.filter((x) => x.postId.startsWith('pg_ins'))).toEqual([
          { postId: 'pg_ins_1', at, views: 10, viewers: 1 },
        ])
        const [r] = await db
          .select()
          .from(fbPostStats)
          .where(eq(fbPostStats.id, 'pg_ins_1'))
        expect(r).toMatchObject({
          views: 120,
          viewsFromFollowers: 91,
          viewsFromNonFollowers: 9,
          viewsByDistribution: { page_owned: 40 },
          viewTimeByAgeGender: { 'M.25-34': 1000 },
          viewTimeByCountry: { VN: 1000 },
          reactionsByType: { like: 1 },
          clicks: 2,
        })
        throw new Rollback()
      })
    } catch (e) {
      if (!(e instanceof Rollback)) throw e
    }
  })

  it('trang chi tiết: chỉ số video theo ngày, kỳ trước, theo dõi/chưa theo dõi, định dạng hiệu quả nhất, mốc lượt xem', async () => {
    try {
      await ctx.db.transaction(async (tx) => {
        const db = tx as unknown as Db
        const now = new Date('2026-12-19T10:00:00Z') // 17:00 VN
        await db.insert(pages).values({ id: 'pg_ins', name: 'Trang' })
        await db.insert(pageStatsDaily).values([
          {
            pageId: 'pg_ins',
            day: '2026-12-19',
            views: 6,
            views3s: 3,
            viewTimeMs: 60000,
            views30s: 1,
            viewsFromFollowers: 1,
            viewsFromNonFollowers: 5,
          },
          {
            pageId: 'pg_ins',
            day: '2026-12-18',
            views: 2,
            views3s: 1,
            viewTimeMs: 1000,
            views30s: 0,
            viewsFromFollowers: 0,
            viewsFromNonFollowers: 2,
          },
          // Kỳ trước của kỳ 7 ngày (05/12 – 11/12).
          {
            pageId: 'pg_ins',
            day: '2026-12-10',
            views: 4,
            views3s: 5,
            viewTimeMs: 2000,
            views30s: 0,
            viewsFromFollowers: 0,
            viewsFromNonFollowers: 4,
          },
        ])
        const repo = createInsightsRepository(db)
        await repo.upsertPosts([
          row({
            id: 'pg_ins_1',
            kind: 'reel',
            views: 40,
            createdTime: new Date('2026-12-18T03:00:00Z'),
          }),
          row({
            id: 'pg_ins_2',
            kind: 'reel',
            views: 60,
            createdTime: new Date('2026-12-17T03:00:00Z'),
          }),
          row({
            id: 'pg_ins_3',
            kind: 'photo',
            videoId: null,
            views: 10,
            createdTime: new Date('2026-12-16T03:00:00Z'),
          }),
        ])
        await repo.addSnapshots([
          {
            postId: 'pg_ins_1',
            at: new Date('2026-12-18T04:00:00Z'),
            views: 5,
            viewers: 2,
          },
          {
            postId: 'pg_ins_1',
            at: new Date('2026-12-18T05:00:00Z'),
            views: 9,
            viewers: 3,
          },
        ])

        const o = await repo.overview(7, now)
        const pg = o.pages.find((x) => x.id === 'pg_ins')
        expect(pg).toMatchObject({
          views3s: { value: 4, previous: 5 },
          viewTimeMs: { value: 61000, previous: 2000 },
          views30s: { value: 1, previous: 0 },
          viewsFromFollowers: { value: 1, previous: 0 },
          viewsFromNonFollowers: { value: 7, previous: 4 },
          // Trung vị reel 50 so với trung vị loại khác 10 ⇒ +400%.
          bestFormat: { kind: 'reel', lift: 4 },
        })
        expect(pg?.views3sSeries.slice(-2)).toEqual([1, 3])
        // 09:00 VN: Facebook chưa chốt ngày gần nhất ⇒ kỳ kết thúc ở ngày đã chốt (18/12).
        const morning = await repo.overview(7, new Date('2026-12-19T02:00:00Z'))
        const pm = morning.pages.find((x) => x.id === 'pg_ins')
        expect(morning.series.at(-1)?.day).toBe('2026-12-18')
        expect(pm?.views3s.value).toBe(1)
        expect(pg?.viewTimeSeries.slice(-2)).toEqual([1000, 60000])

        const c = await repo.content(1, 'pg_ins', now)
        expect(c.days).toBe(1)
        const all = await repo.content(7, 'pg_ins', now)
        const p1 = all.posts.find((x) => x.id === 'pg_ins_1')
        expect(p1?.snapshots).toEqual([
          { at: '2026-12-18T04:00:00.000Z', views: 5, viewers: 2 },
          { at: '2026-12-18T05:00:00.000Z', views: 9, viewers: 3 },
        ])
        expect(p1).toMatchObject({ reactionsByType: { like: 1 }, clicks: 2 })
        throw new Rollback()
      })
    } catch (e) {
      if (!(e instanceof Rollback)) throw e
    }
  })
})
