import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { fbPostSnapshots, fbPostStats, pages } from '../../db/schema'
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
})
