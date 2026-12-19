import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { pages } from '../../db/schema'
import { createAccountsRepository } from './accounts.repository'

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

describe.skipIf(!up)('accounts repository (Postgres, luôn rollback)', () => {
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

  it('thêm tài khoản và page token, đọc lại rồi xoá tài khoản', () =>
    inTx(async (db) => {
      const repo = createAccountsRepository(db)
      await db
        .insert(pages)
        .values({ id: 'pg_acc', name: 'Trang thử', accessToken: 'enc:legacy' })
      await repo.upsertAccount({ id: 'u_acc', name: 'An', userToken: 'enc:u' })
      await repo.upsertPageToken({
        pageId: 'pg_acc',
        accountId: 'u_acc',
        accessToken: 'enc:p',
      })
      expect(await repo.tokensOfPage('pg_acc')).toEqual([
        {
          pageId: 'pg_acc',
          accountId: 'u_acc',
          accessToken: 'enc:p',
          status: 'active',
          lastUsedAt: null,
          accountStatus: 'active',
        },
      ])
      // Đã có page_tokens ⇒ bỏ token cũ, xoá tài khoản không để token quay lại.
      const [pg] = await db
        .select({ t: pages.accessToken })
        .from(pages)
        .where(eq(pages.id, 'pg_acc'))
      expect(pg?.t).toBeNull()
      expect(await repo.pagesWithoutTokens()).not.toContain('pg_acc')
      // Trang chuyển trước khi có bước dọn: token cũ được bỏ khi khởi động.
      await db
        .update(pages)
        .set({ accessToken: 'enc:legacy' })
        .where(eq(pages.id, 'pg_acc'))
      await repo.clearMigratedLegacyTokens()
      const [pg2] = await db
        .select({ t: pages.accessToken })
        .from(pages)
        .where(eq(pages.id, 'pg_acc'))
      expect(pg2?.t).toBeNull()
      expect(await repo.deleteAccount('u_acc')).toEqual({ pageIds: ['pg_acc'] })
      expect(await repo.pagesWithoutTokens()).not.toContain('pg_acc')
      expect(await repo.tokensOfPage('pg_acc')).toEqual([])
    }))
})
