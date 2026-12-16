import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import {
  media,
  pages,
  posts,
  postTargetComments,
  postTargets,
} from '../../db/schema'
import { planSchedule } from '../scheduling/plan-schedule'
import { createPostsRepository } from './posts.repository'
import { createPublishRepository } from './publish.repository'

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
const T = (m: number) => new Date(Date.now() + m * 60_000)

describe.skipIf(!up)('publish.repository (Postgres, luôn rollback)', () => {
  const ctx = createDb(process.env.DATABASE_URL ?? '')
  afterAll(() => ctx.pool.end())

  /** Mỗi test chạy trong một transaction luôn bị rollback: không để lại gì trong DB thật. */
  async function inTx(
    fn: (h: {
      db: Db
      repo: ReturnType<typeof createPublishRepository>
      postsRepo: ReturnType<typeof createPostsRepository>
      add: (v: Partial<typeof postTargets.$inferInsert>) => Promise<string>
      pageId: string
    }) => Promise<void>,
  ) {
    try {
      await ctx.db.transaction(async (tx) => {
        const db = tx as unknown as Db
        const pageId = `test-page-${Date.now()}`
        await db.insert(pages).values({ id: pageId, name: 'test' })
        const add = async (v: Partial<typeof postTargets.$inferInsert>) => {
          const [p] = await db
            .insert(posts)
            .values({ kind: 'text', content: 'x' })
            .returning({ id: posts.id })
          const [r] = await db
            .insert(postTargets)
            .values({
              postId: p?.id ?? '',
              pageId,
              scheduledAt: T(0),
              originalScheduledAt: T(0),
              ...v,
            })
            .returning({ id: postTargets.id })
          return r?.id ?? ''
        }
        await fn({
          db,
          repo: createPublishRepository(db),
          postsRepo: createPostsRepository(db),
          add,
          pageId,
        })
        throw new Rollback()
      })
    } catch (e) {
      if (!(e instanceof Rollback)) throw e
    }
  }

  it('update tôn trọng status guard và scheduledAtLte', () =>
    inTx(async ({ repo, add }) => {
      const id = await add({ scheduledAt: T(20) })
      expect(await repo.update(id, ['publishing'], { attempts: 1 })).toBe(false)
      expect(
        await repo.update(
          id,
          ['queued'],
          { attempts: 1 },
          { scheduledAtLte: T(1) },
        ),
      ).toBe(false)
      expect(
        await repo.update(
          id,
          ['queued'],
          { attempts: 1 },
          { scheduledAtLte: T(30) },
        ),
      ).toBe(true)
      expect((await repo.getTarget(id))?.attempts).toBe(1)
    }))

  it('failStuck chỉ đổi target kẹt, bỏ qua exclude', () =>
    inTx(async ({ repo, add }) => {
      const old = await add({
        status: 'publishing',
        publishingStartedAt: T(-20),
      })
      const keep = await add({
        status: 'publishing',
        publishingStartedAt: T(-20),
      })
      const fresh = await add({
        status: 'publishing',
        publishingStartedAt: T(-5),
      })
      expect(
        (await repo.failStuck(T(-15), 'kẹt', [keep])).map((r) => r.id),
      ).toContain(old)
      expect((await repo.getTarget(old))?.status).toBe('failed')
      expect((await repo.getTarget(keep))?.status).toBe('publishing')
      expect((await repo.getTarget(fresh))?.status).toBe('publishing')
    }))

  it('bài đã hẹn trên Facebook chiếm khung: lập lịch theo quy tắc chọn khung kế tiếp', () =>
    inTx(async ({ repo, postsRepo, add, pageId }) => {
      // Khung 09:30 và 20:00 VN; bài scheduled_on_fb đã ở 09:30 ngày 01/01/2030.
      const s = new Date('2030-01-01T02:30:00Z')
      const fbId = await add({
        status: 'scheduled_on_fb',
        scheduledAt: s,
        originalScheduledAt: s,
      })
      const busy = await postsRepo.busyByPage([pageId])
      expect(busy[pageId]).toEqual([s])
      expect((await repo.scheduleRowsOfPage(pageId)).map((r) => r.id)).toEqual([
        fbId,
      ])
      const [planned] = planSchedule({
        mode: 'rule',
        pageIds: [pageId],
        now: new Date('2030-01-01T00:00:00Z'),
        spacing: { minMinutes: 0, maxMinutes: 0 },
        slotsByPage: {},
        rulesByPage: {
          [pageId]: {
            type: 'fixed_slots',
            slots: [
              { timeOfDay: '09:30', weekdays: [0, 1, 2, 3, 4, 5, 6] },
              { timeOfDay: '20:00', weekdays: [0, 1, 2, 3, 4, 5, 6] },
            ],
            firstPostImmediately: false,
            quietHours: false,
          },
        },
        lastByPage: { [pageId]: s },
        busyByPage: busy,
        rng: () => 0,
      })
      expect(planned?.scheduledAt).toEqual(new Date('2030-01-01T13:00:00Z'))
    }))

  it('dueQueued lấy queued đến hạn', () =>
    inTx(async ({ repo, add }) => {
      const due = await add({ scheduledAt: T(-1) })
      const far = await add({ scheduledAt: T(60) })
      const list = (await repo.dueQueued(T(1))).map((d) => d.id)
      expect(list).toContain(due)
      expect(list).not.toContain(far)
    }))

  it('lastPublishedAt trả về Date', () =>
    inTx(async ({ repo, add, pageId }) => {
      expect(await repo.lastPublishedAt(pageId)).toBeNull()
      const at = new Date(Date.now() - 60_000)
      await add({ status: 'published', publishedAt: at })
      const got = await repo.lastPublishedAt(pageId)
      expect(got).toBeInstanceOf(Date)
      expect(got?.getTime()).toBe(at.getTime())
    }))

  it('createWithTargets lưu posts.comments, sourceFilename, post_target_comments và giữ media.postId=null cho ảnh comment', () =>
    inTx(async ({ db, postsRepo, pageId }) => {
      const [postImg] = await db
        .insert(media)
        .values({
          mime: 'image/jpeg',
          size: 100,
          kind: 'image',
          path: 'post.jpg',
        })
        .returning({ id: media.id })
      const [cmtImg] = await db
        .insert(media)
        .values({
          mime: 'image/png',
          size: 200,
          kind: 'image',
          path: 'cmt.png',
        })
        .returning({ id: media.id })

      const res = await postsRepo.createWithTargets({
        post: {
          kind: 'photos',
          content: 'Bài nhiều comment',
          linkUrl: null,
          firstComment: null,
          comments: [
            { text: 'Tầng 1', mediaId: cmtImg?.id ?? null },
            { text: 'Tầng 2', mediaId: null },
          ],
          sourceFilename: '05_clip_hay.mp4',
        },
        mediaIds: [postImg?.id ?? ''],
        targets: [
          {
            pageId,
            scheduledAt: T(10),
            renderedContent: 'Bài nhiều comment',
            renderedComment: 'Tầng 1',
            renderedComments: [
              {
                text: 'Tầng 1',
                mediaId: cmtImg?.id ?? null,
                mediaUrl: `/api/media/${cmtImg?.id}/file`,
              },
              { text: 'Tầng 2', mediaId: null, mediaUrl: null },
            ],
          },
        ],
      })

      const [savedPost] = await db
        .select()
        .from(posts)
        .where(eq(posts.id, res.postId))
      expect(savedPost?.comments).toEqual([
        { text: 'Tầng 1', mediaId: cmtImg?.id ?? null },
        { text: 'Tầng 2', mediaId: null },
      ])
      expect(savedPost?.sourceFilename).toBe('05_clip_hay.mp4')

      const targetId = res.targets[0]?.id ?? ''
      const [savedTarget] = await db
        .select()
        .from(postTargets)
        .where(eq(postTargets.id, targetId))
      expect(savedTarget?.renderedComment).toBe('Tầng 1')

      const commentRows = await db
        .select()
        .from(postTargetComments)
        .where(eq(postTargetComments.targetId, targetId))
      expect(commentRows).toHaveLength(2)
      expect(commentRows[0]).toMatchObject({
        orderIndex: 0,
        text: 'Tầng 1',
        mediaId: cmtImg?.id ?? null,
        status: 'pending',
      })
      expect(commentRows[1]).toMatchObject({
        orderIndex: 1,
        text: 'Tầng 2',
        mediaId: null,
        status: 'pending',
      })

      const [postMediaRow] = await db
        .select({ postId: media.postId })
        .from(media)
        .where(eq(media.id, postImg?.id ?? ''))
      const [cmtMediaRow] = await db
        .select({ postId: media.postId })
        .from(media)
        .where(eq(media.id, cmtImg?.id ?? ''))
      expect(postMediaRow?.postId).toBe(res.postId)
      expect(cmtMediaRow?.postId).toBeNull()
    }))

  it('createWithTargets fallback chèn 1 dòng post_target_comments khi thiếu renderedComments nhưng có renderedComment', () =>
    inTx(async ({ db, postsRepo, pageId }) => {
      const pageId2 = `${pageId}-2`
      await db.insert(pages).values({ id: pageId2, name: 'test 2' })
      const res = await postsRepo.createWithTargets({
        post: {
          kind: 'text',
          content: 'V1 comment',
          linkUrl: null,
          firstComment: 'Bình luận v1',
        },
        mediaIds: [],
        targets: [
          {
            pageId,
            scheduledAt: T(15),
            renderedContent: 'V1 comment',
            renderedComment: 'Bình luận v1',
          },
          {
            pageId: pageId2,
            scheduledAt: T(20),
            renderedContent: 'Không comment',
            renderedComment: null,
          },
        ],
      })

      const t1Rows = await db
        .select()
        .from(postTargetComments)
        .where(eq(postTargetComments.targetId, res.targets[0]?.id ?? ''))
      const t2Rows = await db
        .select()
        .from(postTargetComments)
        .where(eq(postTargetComments.targetId, res.targets[1]?.id ?? ''))

      expect(t1Rows).toHaveLength(1)
      expect(t1Rows[0]).toMatchObject({
        orderIndex: 0,
        text: 'Bình luận v1',
        mediaId: null,
        status: 'pending',
      })
      expect(t2Rows).toHaveLength(0)
    }))

  it('không để lại dữ liệu sau khi chạy', async () => {
    const r = await ctx.pool.query(
      "select count(*)::int as n from pages where id like 'test-page-%'",
    )
    expect(r.rows[0].n).toBe(0)
  })
})
