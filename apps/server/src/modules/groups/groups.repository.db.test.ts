import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ScheduleRule } from '@tap/shared'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import {
  contentPools,
  pages,
  poolAssignments,
  scheduleRules,
} from '../../db/schema'
import { createRulesRepository } from '../rules/rules.repository'
import { createGroupsRepository } from './groups.repository'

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

const rule: ScheduleRule = {
  type: 'interval',
  intervalMinutes: 60,
  firstPostImmediately: false,
  quietHours: false,
}

describe.skipIf(!up)(
  'groups + rules repository (Postgres, luôn rollback)',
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

    it('gán trang sang nhóm khác thì rời nhóm cũ; xoá nhóm dọn quy tắc và kho gán', () =>
      inTx(async (db) => {
        const groups = createGroupsRepository(db)
        const rules = createRulesRepository(db)
        await db.insert(pages).values({ id: 'tp1', name: 'tp1' })
        const a = await groups.create('tạm A')
        const b = await groups.create('tạm B')
        await groups.assignPages(a, ['tp1'])
        await groups.assignPages(b, ['tp1'])
        expect((await groups.get(a))?.pageIds).toEqual([])
        expect((await groups.get(b))?.pageIds).toEqual(['tp1'])

        // Trang không có quy tắc riêng, nhóm có ⇒ source 'group'.
        await rules.upsertMany([{ type: 'group', id: b }], rule)
        expect(await rules.getEffectiveWithSource('tp1')).toEqual({
          rule,
          source: 'group',
        })
        await rules.upsertMany([{ type: 'page', id: 'tp1' }], rule)
        expect((await rules.getEffectiveWithSource('tp1'))?.source).toBe('page')

        const [pool] = await db
          .insert(contentPools)
          .values({ kind: 'caption', name: 'x' })
          .returning({ id: contentPools.id })
        await db.insert(poolAssignments).values({
          ownerType: 'group',
          ownerId: b,
          kind: 'caption',
          poolId: pool?.id ?? '',
        })

        await groups.remove(b)
        const [p] = await db.select().from(pages).where(eq(pages.id, 'tp1'))
        expect(p?.groupId).toBeNull()
        expect(
          await db
            .select()
            .from(scheduleRules)
            .where(eq(scheduleRules.ownerId, b)),
        ).toEqual([])
        expect(
          await db
            .select()
            .from(poolAssignments)
            .where(eq(poolAssignments.ownerId, b)),
        ).toEqual([])
      }))
  },
)
