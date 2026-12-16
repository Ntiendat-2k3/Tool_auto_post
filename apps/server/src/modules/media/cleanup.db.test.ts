import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import {
  contentPools,
  media,
  pages,
  poolItems,
  posts,
  postTargetComments,
  postTargets,
} from '../../db/schema'
import { createCleanupRepo } from './cleanup'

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

describe.skipIf(!up)('cleanup repository (Postgres, luôn rollback)', () => {
  const ctx = createDb(process.env.DATABASE_URL ?? '')
  afterAll(() => ctx.pool.end())

  async function inTx(fn: (db: Db) => Promise<void>) {
    try {
      await ctx.db.transaction(async (tx) => {
        await fn(tx as unknown as Db)
        throw new Rollback()
      })
    } catch (e) {
      if (!(e instanceof Rollback)) throw e
    }
  }

  it('orphanCandidates & purgeMediaRecord bảo vệ media đang gắn pool_items, post_target_comments hoặc posts', () =>
    inTx(async (db) => {
      const repo = createCleanupRepo(db)
      const now = new Date('2026-12-16T12:00:00Z')
      const oldCreated = new Date('2026-12-14T12:00:00Z')
      const freshCreated = new Date('2026-12-16T11:00:00Z')
      const before = new Date('2026-12-15T12:00:00Z')

      await db.insert(pages).values({ id: 'pg_clean', name: 'pg_clean' })
      const [post] = await db
        .insert(posts)
        .values({ kind: 'photos', content: 'Post' })
        .returning({ id: posts.id })
      const postId = post?.id ?? ''

      const [target] = await db
        .insert(postTargets)
        .values({
          postId,
          pageId: 'pg_clean',
          scheduledAt: now,
          originalScheduledAt: now,
        })
        .returning({ id: postTargets.id })
      const targetId = target?.id ?? ''

      const [pool] = await db
        .insert(contentPools)
        .values({ kind: 'comment_image', name: 'Kho Ảnh Cleanup' })
        .returning({ id: contentPools.id })
      const poolId = pool?.id ?? ''

      const [
        mOrphanOld,
        mOrphanFresh,
        mDeleted,
        mPostAttached,
        mPoolRef,
        mCommentRef,
      ] = await db
        .insert(media)
        .values([
          {
            postId: null,
            path: '2026-12/orphan-old.jpg',
            mime: 'image/jpeg',
            size: 100,
            kind: 'image',
            createdAt: oldCreated,
          },
          {
            postId: null,
            path: '2026-12/orphan-fresh.jpg',
            mime: 'image/jpeg',
            size: 100,
            kind: 'image',
            createdAt: freshCreated,
          },
          {
            postId: null,
            path: '2026-12/deleted.jpg',
            mime: 'image/jpeg',
            size: 100,
            kind: 'image',
            createdAt: oldCreated,
            deletedAt: oldCreated,
          },
          {
            postId,
            path: '2026-12/post-img.jpg',
            mime: 'image/jpeg',
            size: 100,
            kind: 'image',
            createdAt: oldCreated,
          },
          {
            postId: null,
            path: '2026-12/pool-img.jpg',
            mime: 'image/jpeg',
            size: 100,
            kind: 'image',
            createdAt: oldCreated,
          },
          {
            postId: null,
            path: '2026-12/cmt-img.jpg',
            mime: 'image/jpeg',
            size: 100,
            kind: 'image',
            createdAt: oldCreated,
          },
        ])
        .returning({ id: media.id })

      const orphanOldId = mOrphanOld?.id ?? ''
      const orphanFreshId = mOrphanFresh?.id ?? ''
      const deletedId = mDeleted?.id ?? ''
      const postAttachedId = mPostAttached?.id ?? ''
      const poolRefId = mPoolRef?.id ?? ''
      const commentRefId = mCommentRef?.id ?? ''

      await db.insert(poolItems).values({
        poolId,
        text: 'pool-img.jpg',
        mediaId: poolRefId,
      })
      await db.insert(postTargetComments).values({
        targetId,
        orderIndex: 0,
        text: 'comment có ảnh',
        mediaId: commentRefId,
      })

      const candidates = await repo.orphanCandidates?.(before)
      const candidateIds = new Set((candidates ?? []).map((c) => c.mediaId))
      expect(candidateIds.has(orphanOldId)).toBe(true)
      expect(candidateIds.has(orphanFreshId)).toBe(false)
      expect(candidateIds.has(deletedId)).toBe(false)
      expect(candidateIds.has(postAttachedId)).toBe(false)
      expect(candidateIds.has(poolRefId)).toBe(false)
      expect(candidateIds.has(commentRefId)).toBe(false)

      // purgeMediaRecord chỉ xoá được media không còn tham chiếu
      await repo.purgeMediaRecord?.(poolRefId)
      await repo.purgeMediaRecord?.(commentRefId)
      await repo.purgeMediaRecord?.(postAttachedId)
      await repo.purgeMediaRecord?.(orphanOldId)

      const remaining = await db
        .select({ id: media.id })
        .from(media)
        .where(eq(media.id, orphanOldId))
      expect(remaining).toEqual([])

      for (const protectedId of [poolRefId, commentRefId, postAttachedId]) {
        const rows = await db
          .select({ id: media.id })
          .from(media)
          .where(eq(media.id, protectedId))
        expect(rows).toHaveLength(1)
      }
    }))
})
