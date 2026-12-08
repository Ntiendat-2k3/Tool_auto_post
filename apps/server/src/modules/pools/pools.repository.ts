import type {
  PoolAssignmentDto,
  PoolDto,
  PoolItemDto,
  PoolKind,
} from '@tap/shared'
import { and, count, eq, inArray, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import {
  contentPools,
  pages,
  poolAssignments,
  poolItems,
} from '../../db/schema'

export type PoolOwnerType = 'page' | 'group'
export type PoolItemRow = { id: string; text: string; usedRound: number }

export type PoolsRepository = {
  list(): Promise<PoolDto[]>
  get(id: string): Promise<PoolDto | null>
  create(kind: PoolKind, name: string): Promise<string>
  rename(id: string, name: string): Promise<void>
  remove(id: string): Promise<void>
  listItems(poolId: string): Promise<PoolItemDto[]>
  addItems(poolId: string, texts: string[]): Promise<number>
  removeItem(poolId: string, itemId: string): Promise<void>
  /** poolId = null ⇒ bỏ gán. */
  assign(
    ownerType: PoolOwnerType,
    ownerId: string,
    kind: PoolKind,
    poolId: string | null,
  ): Promise<void>
  /** Mọi dòng gán kho (trang và nhóm). */
  listAssignments(): Promise<PoolAssignmentDto[]>
  /** Các mục của kho hiệu lực (trang, rồi nhóm). Không có kho ⇒ mảng rỗng. */
  getEffectiveItems(pageId: string, kind: PoolKind): Promise<PoolItemRow[]>
  /** Kho hiệu lực của trang theo loại (trang, rồi nhóm). Không có ⇒ null. */
  getEffectivePool(pageId: string, kind: PoolKind): Promise<PoolDto | null>
  /** used_round += 1 cho các mục (id đã xoá thì bỏ qua). */
  incrementUsed(itemIds: string[]): Promise<void>
  /** Tăng used_round có điều kiện (chống bốc trùng khi chạy song song). true nếu trúng dòng. */
  markUsed(itemId: string, oldRound: number, newRound: number): Promise<boolean>
}

export function createPoolsRepository(
  db: ReturnType<typeof createDb>['db'],
): PoolsRepository {
  async function load(id?: string): Promise<PoolDto[]> {
    const rows = await db
      .select({
        id: contentPools.id,
        kind: contentPools.kind,
        name: contentPools.name,
        itemCount: count(poolItems.id),
      })
      .from(contentPools)
      .leftJoin(poolItems, eq(poolItems.poolId, contentPools.id))
      .where(id ? eq(contentPools.id, id) : undefined)
      .groupBy(contentPools.id)
      .orderBy(contentPools.createdAt)
    return rows.map((r) => ({ ...r, itemCount: Number(r.itemCount) }))
  }

  async function assignedPoolId(
    ownerType: PoolOwnerType,
    ownerId: string,
    kind: PoolKind,
  ): Promise<string | null> {
    const rows = await db
      .select({ poolId: poolAssignments.poolId })
      .from(poolAssignments)
      .where(
        and(
          eq(poolAssignments.ownerType, ownerType),
          eq(poolAssignments.ownerId, ownerId),
          eq(poolAssignments.kind, kind),
        ),
      )
    return rows[0]?.poolId ?? null
  }

  /** Id kho hiệu lực: gán theo trang, thiếu thì lấy gán theo nhóm của trang. */
  async function effectivePoolId(
    pageId: string,
    kind: PoolKind,
  ): Promise<string | null> {
    const page = await db
      .select({ groupId: pages.groupId })
      .from(pages)
      .where(eq(pages.id, pageId))
    if (!page[0]) return null
    const poolId = await assignedPoolId('page', pageId, kind)
    if (poolId) return poolId
    return page[0].groupId
      ? assignedPoolId('group', page[0].groupId, kind)
      : null
  }

  return {
    list: () => load(),
    async get(id) {
      return (await load(id))[0] ?? null
    },
    async create(kind, name) {
      const [row] = await db
        .insert(contentPools)
        .values({ kind, name })
        .returning({ id: contentPools.id })
      if (!row) throw new Error('Không tạo được kho')
      return row.id
    },
    async rename(id, name) {
      await db.update(contentPools).set({ name }).where(eq(contentPools.id, id))
    },
    async remove(id) {
      // Mục và gán bị xoá theo FK cascade.
      await db.delete(contentPools).where(eq(contentPools.id, id))
    },
    async listItems(poolId) {
      return db
        .select({ id: poolItems.id, text: poolItems.text })
        .from(poolItems)
        .where(eq(poolItems.poolId, poolId))
        .orderBy(poolItems.createdAt, poolItems.id)
    },
    async addItems(poolId, texts) {
      if (texts.length === 0) return 0
      await db.insert(poolItems).values(texts.map((text) => ({ poolId, text })))
      return texts.length
    },
    async removeItem(poolId, itemId) {
      await db
        .delete(poolItems)
        .where(and(eq(poolItems.poolId, poolId), eq(poolItems.id, itemId)))
    },
    listAssignments() {
      return db
        .select({
          ownerType: poolAssignments.ownerType,
          ownerId: poolAssignments.ownerId,
          kind: poolAssignments.kind,
          poolId: poolAssignments.poolId,
        })
        .from(poolAssignments)
        .orderBy(
          poolAssignments.ownerType,
          poolAssignments.ownerId,
          poolAssignments.kind,
        )
    },
    async assign(ownerType, ownerId, kind, poolId) {
      if (poolId === null) {
        await db
          .delete(poolAssignments)
          .where(
            and(
              eq(poolAssignments.ownerType, ownerType),
              eq(poolAssignments.ownerId, ownerId),
              eq(poolAssignments.kind, kind),
            ),
          )
        return
      }
      await db
        .insert(poolAssignments)
        .values({ ownerType, ownerId, kind, poolId })
        .onConflictDoUpdate({
          target: [
            poolAssignments.ownerType,
            poolAssignments.ownerId,
            poolAssignments.kind,
          ],
          set: { poolId },
        })
    },
    async getEffectivePool(pageId, kind) {
      const poolId = await effectivePoolId(pageId, kind)
      return poolId ? ((await load(poolId))[0] ?? null) : null
    },
    async getEffectiveItems(pageId, kind) {
      const poolId = await effectivePoolId(pageId, kind)
      if (!poolId) return []
      return db
        .select({
          id: poolItems.id,
          text: poolItems.text,
          usedRound: poolItems.usedRound,
        })
        .from(poolItems)
        .where(eq(poolItems.poolId, poolId))
    },
    async incrementUsed(itemIds) {
      if (itemIds.length === 0) return
      await db
        .update(poolItems)
        .set({ usedRound: sql`${poolItems.usedRound} + 1` })
        .where(inArray(poolItems.id, itemIds))
    },
    async markUsed(itemId, oldRound, newRound) {
      const rows = await db
        .update(poolItems)
        .set({ usedRound: newRound })
        .where(and(eq(poolItems.id, itemId), eq(poolItems.usedRound, oldRound)))
        .returning({ id: poolItems.id })
      return rows.length > 0
    },
  }
}
