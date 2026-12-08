import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { alerts } from '../../db/schema'
import { type AlertFinding, createAlertsRepository } from './alerts.repository'
import type { CheckDef } from './checks/types'
import { runChecks } from './run-checks'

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

const finding = (scope: string): AlertFinding => ({
  code: 'token_invalid',
  scope,
  severity: 'blocking',
  message: 'Token hỏng',
  fixHint: 'Nhập lại token',
  fixPath: '/pages',
})
const T = (m: number) => new Date(Date.UTC(2026, 11, 8, 10, m))

describe.skipIf(!up)('runChecks (Postgres, luôn rollback)', () => {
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

  it('mới ⇒ insert; còn ⇒ count 2, không mới; hết ⇒ resolved_at', async () => {
    await inTx(async (db) => {
      const repo = createAlertsRepository(db)
      let current: AlertFinding[] = [finding('p1')]
      const checks: CheckDef[] = [
        { code: 'token_invalid', run: async () => current },
      ]
      const row = async () =>
        (await db.select().from(alerts).where(eq(alerts.scope, 'p1')))[0]

      const first = await runChecks(checks, repo, T(0))
      expect(first).toEqual([finding('p1')])
      expect((await row())?.count).toBe(1)

      const second = await runChecks(checks, repo, T(10))
      expect(second).toEqual([])
      expect((await row())?.count).toBe(2)

      current = []
      await runChecks(checks, repo, T(20))
      expect((await row())?.resolvedAt).not.toBeNull()
    })
  })

  it('đã ẩn mà còn ⇒ không hiện ở open nhưng vẫn tăng count; cảnh báo sự kiện không bị đóng', async () => {
    await inTx(async (db) => {
      const repo = createAlertsRepository(db)
      const checks: CheckDef[] = [
        { code: 'token_invalid', run: async () => [finding('p2')] },
      ]
      await runChecks(checks, repo, T(0))
      await repo.upsert(
        { ...finding('t1'), code: 'fb_publish_unconfirmed', severity: 'minor' },
        T(0),
      )
      const [a] = await db.select().from(alerts).where(eq(alerts.scope, 'p2'))
      await repo.dismiss(a?.id ?? '')

      await runChecks(checks, repo, T(10))
      const [after] = await db
        .select()
        .from(alerts)
        .where(eq(alerts.scope, 'p2'))
      expect(after?.count).toBe(2)
      expect(after?.dismissed).toBe(true)
      const open = await repo.list('open')
      expect(open.some((x) => x.id === a?.id)).toBe(false)
      expect(open.some((x) => x.code === 'fb_publish_unconfirmed')).toBe(true)
    })
  })
})
