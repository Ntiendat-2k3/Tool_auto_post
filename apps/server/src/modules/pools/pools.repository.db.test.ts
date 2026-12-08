import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import { pages } from '../../db/schema'
import { createGroupsRepository } from '../groups/groups.repository'
import { createPoolsRepository } from './pools.repository'
import { createPoolsService } from './pools.service'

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

describe.skipIf(!up)('pools repository (Postgres, luôn rollback)', () => {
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

  it('trang không gán kho, nhóm có kho ⇒ bốc từ kho của nhóm; trang gán riêng thì ưu tiên', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const groups = createGroupsRepository(db)
      const svc = createPoolsService({
        repo,
        existingOwnerIds: async () => ['tp1'],
        rng: () => 0,
      })
      await db.insert(pages).values({ id: 'tp1', name: 'tp1' })
      const g = await groups.create('tạm G')
      await groups.assignPages(g, ['tp1'])
      const groupPool = await repo.create('caption', 'kho nhóm')
      await repo.addItems(groupPool, ['của nhóm'])
      await repo.assign('group', g, 'caption', groupPool)

      expect(await svc.pick('tp1', 'caption')).toBe('của nhóm')

      const pagePool = await repo.create('caption', 'kho trang')
      await repo.addItems(pagePool, ['của trang'])
      await repo.assign('page', 'tp1', 'caption', pagePool)
      expect(await svc.pick('tp1', 'caption')).toBe('của trang')

      // consume: tăng used_round, id không tồn tại bị bỏ qua.
      const [item] = await repo.getEffectiveItems('tp1', 'caption')
      await svc.consume([
        item?.id ?? '',
        '00000000-0000-4000-8000-000000000000',
      ])
      expect(
        (await repo.getEffectiveItems('tp1', 'caption'))[0]?.usedRound,
      ).toBe(2)
    }))

  it('listAssignments trả mọi dòng gán của trang và nhóm', () =>
    inTx(async (db) => {
      const repo = createPoolsRepository(db)
      const groups = createGroupsRepository(db)
      await db.insert(pages).values({ id: 'tp2', name: 'tp2' })
      const g = await groups.create('tạm G2')
      const cap = await repo.create('caption', 'kho caption')
      const link = await repo.create('link', 'kho link')
      await repo.assign('page', 'tp2', 'caption', cap)
      await repo.assign('group', g, 'link', link)

      const mine = (await repo.listAssignments()).filter(
        (a) => a.ownerId === 'tp2' || a.ownerId === g,
      )
      expect(mine).toEqual([
        { ownerType: 'group', ownerId: g, kind: 'link', poolId: link },
        { ownerType: 'page', ownerId: 'tp2', kind: 'caption', poolId: cap },
      ])
    }))
})
