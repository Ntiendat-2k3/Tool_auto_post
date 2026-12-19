import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import {
  bioBatches,
  bioBatchItems,
  contentPools,
  pageGroups,
  pages,
  posts,
  postTargets,
} from '../../db/schema'
import { createBioService } from './bio.service'
import { createPagesRepository } from './pages.repository'

const envFile = resolve(import.meta.dirname, '../../../../../.env')
if (!process.env.DATABASE_URL && existsSync(envFile)) {
  process.loadEnvFile(envFile)
}

const url = process.env.DATABASE_URL
type Db = ReturnType<typeof createDb>['db']
class Rollback extends Error {}

async function inTx(run: (db: Db) => Promise<void>) {
  const { db, pool } = createDb(url ?? '')
  try {
    await db.transaction(async (tx) => {
      await run(tx as unknown as Db)
      throw new Rollback()
    })
  } catch (error) {
    if (!(error instanceof Rollback)) throw error
  } finally {
    await pool.end()
  }
}

describe.skipIf(!url)('bio schema (Postgres)', () => {
  it('gỡ trang khỏi ứng dụng, xóa token, giữ lịch sử, chặn khi còn bài chờ và cho nhập lại', () =>
    inTx(async (db) => {
      const repo = createPagesRepository(db)
      const page = {
        id: randomUUID(),
        name: 'A',
        pictureUrl: null,
        accessToken: 'original',
        publishMode: 'tool',
      } as const
      const busy = { ...page, id: randomUUID(), name: 'B' }
      await repo.upsertMany([page, busy])
      const [post] = await db
        .insert(posts)
        .values({ kind: 'text', content: 'Test' })
        .returning()
      if (!post) throw Error('Thiếu bài mẫu')
      const target = {
        postId: post.id,
        scheduledAt: new Date(),
        originalScheduledAt: new Date(),
      }
      await db.insert(postTargets).values([
        { ...target, pageId: page.id, status: 'published' },
        { ...target, pageId: busy.id, status: 'queued' },
      ])
      expect(await repo.removeMany?.([page.id, busy.id])).toEqual([page.id])
      expect(await repo.get(page.id)).toBeNull()
      expect((await repo.getMany([page.id, busy.id])).map((p) => p.id)).toEqual(
        [busy.id],
      )
      expect((await repo.list()).some((p) => p.id === page.id)).toBe(false)
      expect(
        (await db.select().from(pages).where(eq(pages.id, page.id)))[0],
      ).toMatchObject({ accessToken: null, status: 'disabled' })
      expect(
        await db
          .select()
          .from(postTargets)
          .where(eq(postTargets.postId, post.id)),
      ).toHaveLength(2)
      await repo.upsertMany([{ ...page, accessToken: 'new' }])
      expect(await repo.get(page.id)).toMatchObject({
        status: 'active',
        accessToken: 'new',
      })
    }))

  it('defaults page about to null and preserves it across refreshes', () =>
    inTx(async (db) => {
      const repository = createPagesRepository(db)
      const page = {
        id: randomUUID(),
        name: 'Bio test',
        pictureUrl: null,
        accessToken: 'test-token',
        publishMode: 'tool',
      } as const
      await repository.upsertMany([page])
      expect(await repository.get(page.id)).toMatchObject({ about: null })
      await repository.setAbout?.(page.id, 'Saved bio')
      await repository.upsertMany([{ ...page, name: 'Refreshed name' }])
      expect(await repository.get(page.id)).toMatchObject({
        name: 'Refreshed name',
        about: 'Saved bio',
      })
    }))

  it('preserves batches after group and pool deletion and cascades item deletion', () =>
    inTx(async (db) => {
      const groupId = randomUUID()
      const poolId = randomUUID()
      const batchId = randomUUID()
      const pageId = randomUUID()
      const secondPageId = randomUUID()
      await db.insert(pageGroups).values({ id: groupId, name: groupId })
      await db
        .insert(contentPools)
        .values({ id: poolId, kind: 'bio', name: poolId })
      await db.insert(pages).values([
        { id: pageId, name: 'Bio test' },
        { id: secondPageId, name: 'Second bio test' },
      ])
      await db.insert(bioBatches).values({
        id: batchId,
        scope: 'group',
        groupId,
        mode: 'pool',
        poolId,
        totalCount: 2,
      })
      await db.insert(bioBatchItems).values([
        {
          batchId,
          pageId,
          pageName: 'Bio test',
          previousAbout: '',
          nextAbout: 'Next bio',
        },
        {
          batchId,
          pageId: secondPageId,
          pageName: 'Second bio test',
          nextAbout: 'Next bio',
        },
      ])

      await db.delete(pageGroups).where(eq(pageGroups.id, groupId))
      await db.delete(contentPools).where(eq(contentPools.id, poolId))
      const [batch] = await db
        .select()
        .from(bioBatches)
        .where(eq(bioBatches.id, batchId))
      expect(batch).toMatchObject({
        groupId: null,
        poolId: null,
        status: 'queued',
        doneCount: 0,
        failedCount: 0,
        undoneCount: 0,
      })
      await db.delete(pages).where(eq(pages.id, secondPageId))
      const survivingItems = await db
        .select()
        .from(bioBatchItems)
        .where(eq(bioBatchItems.batchId, batchId))
      expect(survivingItems).toMatchObject([
        { pageId, previousAbout: '', status: 'pending' },
      ])
      await db.delete(bioBatches).where(eq(bioBatches.id, batchId))
      expect(
        await db
          .select()
          .from(bioBatchItems)
          .where(eq(bioBatchItems.batchId, batchId)),
      ).toEqual([])
    }))
})

it.skipIf(!url)(
  'guards duplicate and stale actions, recounts and restores empty bio',
  () =>
    inTx(async (db) => {
      const { createBioRepository } = await import('./bio.repository')
      const repo = createBioRepository(db)
      const pageId = randomUUID()
      await db.insert(pages).values({ id: pageId, name: 'a' })
      const { id } = await repo.createBatchWithItems(
        { scope: 'page', mode: 'single', groupId: null, poolId: null },
        [{ pageId, pageName: 'a', nextAbout: 'new' }],
      )
      const apply = { batchId: id, action: 'apply' } as const
      const undo = { batchId: id, action: 'undo' } as const
      expect(await repo.claimQueuedBatch(undo)).toBeNull()
      const item = (await repo.claimQueuedBatch(apply))?.[0]
      if (!item) throw Error('not claimed')
      expect(await repo.claimQueuedBatch(apply)).toBeNull()
      await repo.updateItem(item, { status: 'succeeded', previousAbout: '' })
      await repo.finalizeBatchWithCounts(apply)
      expect(await repo.getBatch(id)).toMatchObject({
        doneCount: 1,
        status: 'completed',
      })
      await repo.transitionToUndoQueued(id)
      expect(await repo.claimQueuedBatch(apply)).toBeNull()
      const restore = (await repo.claimQueuedBatch(undo))?.[0]
      if (!restore) throw Error('not claimed')
      await repo.updateItem(restore, { status: 'undone' })
      await repo.finalizeBatchWithCounts(undo)
      expect(await repo.getBatch(id)).toMatchObject({
        doneCount: 1,
        undoneCount: 1,
        status: 'undone',
      })
      expect(await createPagesRepository(db).get(pageId)).toMatchObject({
        about: '',
      })
    }),
)

it.skipIf(!url)(
  'recovers rejected enqueue only while queued and allows undo retry',
  () =>
    inTx(async (db) => {
      const { createBioRepository } = await import('./bio.repository')

      const repo = createBioRepository(db)
      const pageId = randomUUID()
      await db.insert(pages).values({ id: pageId, name: 'a' })
      let id = ''
      let claim = false
      const service = createBioService({
        repo,
        pools: {} as never,
        enqueueBioBatch: async (job) => {
          id = job.batchId
          if (claim) await repo.claimQueuedBatch(job)
          throw Error('sensitive')
        },
      })
      const input = {
        scope: 'page',
        pageId,
        mode: 'single',
        about: 'test',
      } as const
      await expect(service.startBatch(input)).rejects.toMatchObject({
        status: 503,
      })
      expect(await repo.getBatch(id)).toMatchObject({
        status: 'completed',
        failedCount: 1,
        items: [{ status: 'failed' }],
      })
      expect(JSON.stringify(await repo.getBatch(id))).not.toContain('sensitive')
      claim = true
      await expect(service.startBatch(input)).rejects.toMatchObject({
        status: 503,
      })
      const batch = await repo.getBatch(id)
      expect(batch).toMatchObject({
        status: 'running',
        items: [{ status: 'pending' }],
      })
      await db
        .update(bioBatchItems)
        .set({ status: 'succeeded' })
        .where(eq(bioBatchItems.batchId, id))
      await repo.finalizeBatchWithCounts({ batchId: id, action: 'apply' })
      claim = false
      await expect(service.undoBatch(id)).rejects.toMatchObject({ status: 503 })
      expect(await repo.getBatch(id)).toMatchObject({
        status: 'completed',
        doneCount: 1,
        items: [{ status: 'succeeded' }],
      })
      expect(await repo.transitionToUndoQueued(id)).toBe(true)
    }),
)
