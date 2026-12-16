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
} from '../../db/schema'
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
