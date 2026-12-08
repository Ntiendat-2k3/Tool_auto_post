import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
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

describe.skipIf(!up)('publish.repository (Postgres)', () => {
  const ctx = createDb(process.env.DATABASE_URL ?? '')
  const repo = createPublishRepository(ctx.db)
  const pageId = `test-page-${Date.now()}`
  const postIds: string[] = []
  const ids: string[] = []
  const T = (m: number) => new Date(Date.now() + m * 60_000)

  async function addTarget(v: Partial<typeof postTargets.$inferInsert>) {
    const [p] = await ctx.db
      .insert(posts)
      .values({ kind: 'text', content: 'x' })
      .returning({ id: posts.id })
    const postId = p?.id ?? ''
    postIds.push(postId)
    const [r] = await ctx.db
      .insert(postTargets)
      .values({
        postId,
        pageId,
        scheduledAt: T(0),
        originalScheduledAt: T(0),
        ...v,
      })
      .returning({ id: postTargets.id })
    ids.push(r?.id ?? '')
    return r?.id ?? ''
  }

  beforeAll(async () => {
    await ctx.db.insert(pages).values({ id: pageId, name: 'test' })
  })

  afterAll(async () => {
    if (ids.length) {
      await ctx.db.delete(postTargets).where(inArray(postTargets.id, ids))
    }
    if (postIds.length) {
      await ctx.db.delete(posts).where(inArray(posts.id, postIds))
    }
    await ctx.db.delete(pages).where(eq(pages.id, pageId))
    await ctx.pool.end()
  })

  it('update tôn trọng status guard và scheduledAtLte', async () => {
    const id = await addTarget({ scheduledAt: T(20) })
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
  })

  it('failStuck chỉ đổi target kẹt, bỏ qua exclude', async () => {
    const old = await addTarget({
      status: 'publishing',
      publishingStartedAt: T(-20),
    })
    const keep = await addTarget({
      status: 'publishing',
      publishingStartedAt: T(-20),
    })
    const fresh = await addTarget({
      status: 'publishing',
      publishingStartedAt: T(-5),
    })
    const n = await repo.failStuck(T(-15), 'kẹt', [keep])
    expect(n).toBeGreaterThanOrEqual(1)
    expect((await repo.getTarget(old))?.status).toBe('failed')
    expect((await repo.getTarget(keep))?.status).toBe('publishing')
    expect((await repo.getTarget(fresh))?.status).toBe('publishing')
  })

  it('dueQueued lấy queued đến hạn', async () => {
    const due = await addTarget({ scheduledAt: T(-1) })
    const far = await addTarget({ scheduledAt: T(60) })
    const list = (await repo.dueQueued(T(1))).map((d) => d.id)
    expect(list).toContain(due)
    expect(list).not.toContain(far)
  })

  it('lastPublishedAt trả về Date', async () => {
    expect(await repo.lastPublishedAt(pageId)).toBeNull()
    const at = new Date(Date.now() - 60_000)
    await addTarget({ status: 'published', publishedAt: at })
    const got = await repo.lastPublishedAt(pageId)
    expect(got).toBeInstanceOf(Date)
    expect(got?.getTime()).toBe(at.getTime())
  })
})
