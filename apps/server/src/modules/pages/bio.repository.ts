import type { BioBatchDto } from '@tap/shared'
import { and, desc, eq, exists, inArray, notExists, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import {
  bioBatches as batches,
  bioBatchItems as items,
  pages,
} from '../../db/schema'
import type { BioBatchJob } from '../../jobs/queues'

type Db = ReturnType<typeof createDb>['db']
type Item = typeof items.$inferSelect
type Batch = typeof batches.$inferSelect
type Outcome =
  | { status: 'succeeded'; previousAbout: string | null }
  | { status: 'undone' }
  | { status: 'failed' | 'undo_failed'; errorMessage: string }
function dto(batch: Batch, rows: Item[]): BioBatchDto {
  return {
    ...batch,
    createdAt: batch.createdAt.toISOString(),
    updatedAt: batch.updatedAt.toISOString(),
    items: rows.map(({ createdAt: _, ...item }) => ({
      ...item,
      updatedAt: item.updatedAt.toISOString(),
    })),
  }
}
function eligible({ batchId, action }: BioBatchJob) {
  return and(
    eq(items.batchId, batchId),
    eq(items.status, action === 'apply' ? 'pending' : 'succeeded'),
  )
}
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
async function claim(tx: Tx, job: BioBatchJob) {
  // Pending items distinguish initial apply from a requeued undo.
  // A queued apply can also have zero items left after page deletions.
  const opposite = tx
    .select()
    .from(items)
    .where(
      eligible({
        ...job,
        action: job.action === 'apply' ? 'undo' : 'apply',
      }),
    )
  const [claimed] = await tx
    .update(batches)
    .set({ status: 'running', updatedAt: new Date() })
    .where(
      and(
        eq(batches.id, job.batchId),
        eq(batches.status, 'queued'),
        notExists(opposite),
      ),
    )
    .returning()

  return claimed
}
async function finalize(tx: Tx, { batchId, action }: BioBatchJob) {
  const count = (condition: ReturnType<typeof eq>) =>
    sql<number>`count(*) filter (where ${condition})`.mapWith(Number)

  const [counts] = await tx
    .select({
      doneCount: count(inArray(items.status, ['succeeded', 'undone'])),
      failedCount: count(inArray(items.status, ['failed', 'undo_failed'])),
      undoneCount: count(eq(items.status, 'undone')),
      remaining: count(inArray(items.status, ['succeeded', 'undo_failed'])),
    })
    .from(items)
    .where(eq(items.batchId, batchId))
  if (!counts) throw Error('Missing counts')
  const { remaining, ...totals } = counts
  await tx
    .update(batches)
    .set({
      ...totals,
      status: action === 'undo' && !remaining ? 'undone' : 'completed',
      updatedAt: new Date(),
    })
    .where(and(eq(batches.id, batchId), eq(batches.status, 'running')))
}
export function createBioRepository(db: Db) {
  return {
    async activePages(ids: string[], groupId: string | null) {
      const rows = await db
        .select({ id: pages.id, name: pages.name })
        .from(pages)
        .where(
          and(
            eq(pages.status, 'active'),
            groupId ? eq(pages.groupId, groupId) : inArray(pages.id, ids),
          ),
        )
        .orderBy(pages.id)
      if (groupId) return rows
      const byId = new Map(rows.map((row) => [row.id, row]))
      return [...new Set(ids)].flatMap((id) => byId.get(id) ?? [])
    },
    async createBatchWithItems(
      input: Pick<Batch, 'scope' | 'groupId' | 'poolId' | 'mode'>,
      targets: Pick<Item, 'pageId' | 'pageName' | 'nextAbout'>[],
    ) {
      return db.transaction(async (tx) => {
        const [batch] = await tx
          .insert(batches)
          .values({ ...input, totalCount: targets.length })
          .returning()
        if (!batch) throw Error('Missing batch')
        const rows = await tx
          .insert(items)
          .values(targets.map((target) => ({ ...target, batchId: batch.id })))
          .returning()
        return dto(batch, rows)
      })
    },
    async getBatch(id: string) {
      const [batch] = await db.select().from(batches).where(eq(batches.id, id))
      if (!batch) return null
      return dto(
        batch,
        await db
          .select()
          .from(items)
          .where(eq(items.batchId, id))
          .orderBy(items.id),
      )
    },
    async listBatches(limit: number) {
      const rows = await db
        .select()
        .from(batches)
        .orderBy(desc(batches.createdAt))
        .limit(limit)
      const all = await db
        .select()
        .from(items)
        .where(
          inArray(
            items.batchId,
            rows.map((b) => b.id),
          ),
        )
        .orderBy(items.id)
      return rows.map((b) =>
        dto(
          b,
          all.filter((i) => i.batchId === b.id),
        ),
      )
    },
    async transitionToUndoQueued(id: string) {
      const [row] = await db
        .update(batches)
        .set({ status: 'queued', updatedAt: new Date() })
        .where(
          and(
            eq(batches.id, id),
            eq(batches.status, 'completed'),
            exists(
              db
                .select()
                .from(items)
                .where(eligible({ batchId: id, action: 'undo' })),
            ),
          ),
        )
        .returning()
      return !!row
    },
    async recoverEnqueueFailure(job: BioBatchJob, message: string) {
      await db.transaction(async (tx) => {
        if (!(await claim(tx, job))) return
        if (job.action === 'undo') {
          await tx
            .update(batches)
            .set({ status: 'completed', updatedAt: new Date() })
            .where(eq(batches.id, job.batchId))
          return
        }
        await tx
          .update(items)
          .set({
            status: 'failed',
            errorMessage: message,
            updatedAt: new Date(),
          })
          .where(eligible(job))
        await finalize(tx, job)
      })
    },
    async claimQueuedBatch(job: BioBatchJob) {
      return db.transaction(async (tx) => {
        const claimed = await claim(tx, job)
        if (!claimed) return null
        return tx
          .update(items)
          .set({ updatedAt: new Date() })
          .where(eligible(job))
          .returning()
      })
    },
    async updateItem(item: Item, outcome: Outcome) {
      await db.transaction(async (tx) => {
        const [changed] = await tx
          .update(items)
          .set({ errorMessage: null, ...outcome, updatedAt: new Date() })
          .where(and(eq(items.id, item.id), eq(items.status, item.status)))
          .returning()
        if (!changed) return
        if (outcome.status === 'succeeded' || outcome.status === 'undone') {
          await tx
            .update(pages)
            .set({
              about:
                outcome.status === 'undone'
                  ? changed.previousAbout
                  : changed.nextAbout,
              updatedAt: new Date(),
            })
            .where(eq(pages.id, item.pageId))
        }
      })
    },
    async failRemaining(job: BioBatchJob, errorMessage: string) {
      await db
        .update(items)
        .set({
          status: job.action === 'apply' ? 'failed' : 'undo_failed',
          errorMessage,
          updatedAt: new Date(),
        })
        .where(eligible(job))
    },
    async finalizeBatchWithCounts({ batchId, action }: BioBatchJob) {
      return db.transaction((tx) => finalize(tx, { batchId, action }))
    },
  }
}
export type BioRepository = ReturnType<typeof createBioRepository>
