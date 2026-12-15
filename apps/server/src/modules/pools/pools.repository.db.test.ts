import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { and, eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createDb } from '../../db/client'
import {
  contentPools,
  pages,
  poolAssignments,
  poolItems,
} from '../../db/schema'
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

  it('ràng buộc seq: nhiều dòng seq = null hợp lệ; trùng (pool_id, seq) khác null báo lỗi 23505', () =>
    inTx(async (db) => {
      const [defaultPool] = await db
        .insert(contentPools)
        .values({ kind: 'caption', name: 'kho mặc định' })
        .returning()
      expect(defaultPool?.strategy).toBe('random')
      expect(defaultPool?.linkedLinkPoolId).toBeNull()

      const [seqPool] = await db
        .insert(contentPools)
        .values({ kind: 'caption', name: 'kho stt', strategy: 'sequential' })
        .returning()
      const poolId = seqPool?.id ?? ''

      const insertedNulls = await db
        .insert(poolItems)
        .values([
          { poolId, text: 'mục null 1', seq: null },
          { poolId, text: 'mục null 2' },
        ])
        .returning()
      expect(insertedNulls).toHaveLength(2)
      expect(insertedNulls.every((r) => r.seq === null)).toBe(true)

      await db.insert(poolItems).values({ poolId, text: 'mục 1', seq: 1 })

      let pgCode: string | undefined
      try {
        await db.insert(poolItems).values({ poolId, text: 'trùng 1', seq: 1 })
      } catch (err) {
        const e = err as { code?: string; cause?: { code?: string } }
        pgCode = e.code ?? e.cause?.code
      }
      expect(pgCode).toBe('23505')
    }))

  it('xoá Link Pool tự đặt linked_link_pool_id và pool_assignments.link_pool_id về null', () =>
    inTx(async (db) => {
      const [linkPool] = await db
        .insert(contentPools)
        .values({ kind: 'link', name: 'kho link' })
        .returning()
      const linkPoolId = linkPool?.id ?? ''

      const [captionPool] = await db
        .insert(contentPools)
        .values({
          kind: 'caption',
          name: 'kho caption gắn link',
          linkedLinkPoolId: linkPoolId,
        })
        .returning()
      const captionPoolId = captionPool?.id ?? ''

      await db.insert(pages).values({ id: 'tp_link_del', name: 'tp_link_del' })
      await db.insert(poolAssignments).values({
        ownerType: 'page',
        ownerId: 'tp_link_del',
        kind: 'caption',
        poolId: null,
        mode: 'filename_link',
        linkPoolId,
      })

      await db.delete(contentPools).where(eq(contentPools.id, linkPoolId))

      const [updatedCap] = await db
        .select()
        .from(contentPools)
        .where(eq(contentPools.id, captionPoolId))
      expect(updatedCap?.linkedLinkPoolId).toBeNull()

      const [updatedAssign] = await db
        .select()
        .from(poolAssignments)
        .where(
          and(
            eq(poolAssignments.ownerType, 'page'),
            eq(poolAssignments.ownerId, 'tp_link_del'),
            eq(poolAssignments.kind, 'caption'),
          ),
        )
      expect(updatedAssign).toEqual({
        ownerType: 'page',
        ownerId: 'tp_link_del',
        kind: 'caption',
        poolId: null,
        mode: 'filename_link',
        linkPoolId: null,
      })
    }))
})
