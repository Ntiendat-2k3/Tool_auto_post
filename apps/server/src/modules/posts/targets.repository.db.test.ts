import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { media, pages, posts, postTargets } from '../../db/schema'
import { createTargetCommentsRepository } from './target-comments.repository'
import { createTargetsRepository } from './targets.repository'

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

describe.skipIf(!up)(
  'targets & targetComments repository (Postgres, luôn rollback)',
  () => {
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

    it('xóa đúng những bài đã chọn, hủy lịch nội bộ và giữ các bài đang xử lý', () =>
      inTx(async (db) => {
        const repo = createTargetsRepository(db)
        const comments = createTargetCommentsRepository(db)
        const statuses = [
          'queued',
          'draft',
          'failed',
          'missed',
          'cancelled',
          'published',
          'publishing',
          'scheduled_on_fb',
          'queued',
        ] as const
        const pageId = 'pg_remove_queue'
        await db.insert(pages).values({ id: pageId, name: 'Trang thử' })
        const inserted = await db
          .insert(posts)
          .values(
            statuses.map((status) => ({
              kind: 'text' as const,
              content: status,
            })),
          )
          .returning()
        const rows = await db
          .insert(postTargets)
          .values(
            inserted.map(({ id }, i) => ({
              postId: id,
              pageId,
              status: statuses[i],
              scheduledAt: new Date(),
              originalScheduledAt: new Date(),
              fbPostId: statuses[i] === 'published' ? 'fb_known' : null,
            })),
          )
          .returning()
        const ids = rows.map((row) => row.id)
        const queuedId = ids[0] ?? ''
        await comments.insertMany([
          { targetId: queuedId, orderIndex: 0, text: 'Chờ' },
        ])
        expect((await repo.removeFromQueue(ids.slice(0, 8))).sort()).toEqual(
          ids.slice(0, 6).sort(),
        )
        expect(await repo.removeFromQueue([queuedId])).toEqual([])
        expect(
          (await repo.list({ pageId })).map((row) => row.id).sort(),
        ).toEqual(ids.slice(6).sort())
        expect(await repo.list({ targetId: queuedId })).toEqual([])
        expect(await repo.get(queuedId)).toBeNull()
        expect(
          await repo.updateIf(queuedId, ['cancelled'], { status: 'queued' }),
        ).toBe(false)
        const saved = await db
          .select()
          .from(postTargets)
          .where(eq(postTargets.pageId, pageId))
        expect(saved).toHaveLength(9)
        expect(saved.filter((t) => t.status === 'cancelled')).toHaveLength(5)
        expect(saved.find((t) => t.status === 'published')?.fbPostId).toBe(
          'fb_known',
        )
        expect((await comments.listForTarget(queuedId))[0]?.status).toBe(
          'cancelled',
        )
      }))

    it('getMany, lockTargetsForUpdate, withTransaction, attachComments, replacePending & claimAndMark', () =>
      inTx(async (db) => {
        const targetComments = createTargetCommentsRepository(db)
        const targetsRepo = createTargetsRepository(db, { targetComments })
        const now = new Date('2026-12-16T12:00:00Z')

        await db.insert(pages).values({ id: 'pg_tdb', name: 'Trang DB' })
        const [post1, post2] = await db
          .insert(posts)
          .values([
            { kind: 'text', content: 'Nội dung test 1' },
            { kind: 'text', content: 'Nội dung test 2' },
          ])
          .returning({ id: posts.id })
        const post1Id = post1?.id ?? ''
        const post2Id = post2?.id ?? ''

        const [t1, t2] = await db
          .insert(postTargets)
          .values([
            {
              postId: post1Id,
              pageId: 'pg_tdb',
              scheduledAt: now,
              originalScheduledAt: now,
              status: 'published',
              fbPostId: 'fb_1',
            },
            {
              postId: post2Id,
              pageId: 'pg_tdb',
              scheduledAt: now,
              originalScheduledAt: now,
              status: 'queued',
            },
          ])
          .returning({ id: postTargets.id })
        const t1Id = t1?.id ?? ''
        const t2Id = t2?.id ?? ''
        const focused = await targetsRepo.list({ targetId: t1Id })
        expect(focused.map((row) => row.id)).toEqual([t1Id])

        const [activeImg, deletedImg] = await db
          .insert(media)
          .values([
            {
              postId: null,
              path: '2026-12/active.jpg',
              mime: 'image/jpeg',
              size: 100,
              kind: 'image',
            },
            {
              postId: null,
              path: '2026-12/deleted.jpg',
              mime: 'image/jpeg',
              size: 100,
              kind: 'image',
              deletedAt: now,
            },
          ])
          .returning({ id: media.id })
        const activeImgId = activeImg?.id ?? ''
        const deletedImgId = deletedImg?.id ?? ''

        // insertMany với orderIndex lộn xộn để test attachComments sắp theo orderIndex
        const inserted = await targetComments.insertMany([
          {
            targetId: t1Id,
            orderIndex: 2,
            text: 'Bình luận failed cũ',
            status: 'failed',
            mediaId: null,
          },
          {
            targetId: t1Id,
            orderIndex: 0,
            text: 'Bình luận đã đăng',
            status: 'posted',
            fbCommentId: 'fb_c0',
            mediaId: activeImgId,
          },
          {
            targetId: t1Id,
            orderIndex: 1,
            text: 'Bình luận pending cũ',
            status: 'pending',
            mediaId: deletedImgId,
          },
        ])
        expect(inserted).toHaveLength(3)
        expect(inserted.find((c) => c.orderIndex === 0)?.mediaPath).toBe(
          '2026-12/active.jpg',
        )
        expect(inserted.find((c) => c.orderIndex === 1)?.mediaPath).toBeNull()

        // getMany gắn comments đúng thứ tự orderIndex
        const many = await targetsRepo.getMany?.([t2Id, t1Id])
        expect(many).toHaveLength(2)
        const loadedT1 = many?.find((r) => r.id === t1Id)
        expect(loadedT1?.comments?.map((c) => c.orderIndex)).toEqual([0, 1, 2])
        expect(loadedT1?.comments?.[0]).toMatchObject({
          text: 'Bình luận đã đăng',
          mediaId: activeImgId,
          mediaUrl: `/api/media/${activeImgId}/file`,
          status: 'posted',
        })

        // replacePending chỉ thay pending/failed, giữ nguyên posted (orderIndex = 0) và nối orderIndex tiếp theo = 1
        const replaced = await targetComments.replacePending(t1Id, [
          { text: 'Mới 1', mediaId: activeImgId },
          { text: 'Mới 2', mediaId: null },
        ])
        expect(replaced.map((c) => c.orderIndex)).toEqual([1, 2])
        const afterReplace = await targetComments.listForTarget(t1Id)
        expect(
          afterReplace.map((c) => [c.orderIndex, c.status, c.text]),
        ).toEqual([
          [0, 'posted', 'Bình luận đã đăng'],
          [1, 'pending', 'Mới 1'],
          [2, 'pending', 'Mới 2'],
        ])

        // claimAndMark cập nhật đúng điều kiện status
        const c1Id = afterReplace[1]?.id ?? ''
        expect(
          await targetComments.claimAndMark(c1Id, ['pending'], {
            status: 'posted',
            fbCommentId: 'fb_c1',
            postedAt: now,
          }),
        ).toBe(true)
        // Gọi lại với ['pending'] phải trả false vì status đã là 'posted'
        expect(
          await targetComments.claimAndMark(c1Id, ['pending'], {
            status: 'failed',
          }),
        ).toBe(false)

        // withTransaction + lockTargetsForUpdate hoạt động trên savepoint/tx
        await targetsRepo.withTransaction?.(
          async ({ targets: txTargets, targetComments: txComments }) => {
            const locked = await txTargets.lockTargetsForUpdate?.([t1Id])
            expect(locked).toHaveLength(1)
            expect(locked?.[0]?.comments).toHaveLength(3)
            const maxIdx = await txComments?.maxOrderIndex(t1Id)
            expect(maxIdx).toBe(2)
            await txComments?.insertMany([
              {
                targetId: t1Id,
                orderIndex: (maxIdx ?? -1) + 1,
                text: 'Backfill trong tx',
                status: 'pending',
              },
            ])
          },
        )
        const afterTx = await targetComments.listForTarget(t1Id)
        expect(afterTx).toHaveLength(4)
        expect(afterTx[3]?.text).toBe('Backfill trong tx')
      }))
  },
)
