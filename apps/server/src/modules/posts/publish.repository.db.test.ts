import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { pages, posts, postTargets } from '../../db/schema'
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
      repo: ReturnType<typeof createPublishRepository>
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
        await fn({ repo: createPublishRepository(db), add, pageId })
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

  it('không để lại dữ liệu sau khi chạy', async () => {
    const r = await ctx.pool.query(
      "select count(*)::int as n from pages where id like 'test-page-%'",
    )
    expect(r.rows[0].n).toBe(0)
  })
})
