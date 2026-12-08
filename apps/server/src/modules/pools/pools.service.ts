import {
  POOL_KINDS,
  type PoolDto,
  type PoolItemDto,
  type PoolKind,
  renderSpintax,
} from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import { pickRotating } from './pick-rotating'
import type { PoolOwnerType, PoolsRepository } from './pools.repository'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TRIES = 3

function cleanName(name: string): string {
  const n = name.trim()
  if (!n) throw new HttpError(400, 'invalid_input', 'Tên kho không được trống')
  return n
}

export function createPoolsService(deps: {
  repo: PoolsRepository
  /** Trả về các id (trong danh sách) đang tồn tại, theo loại chủ sở hữu. */
  existingOwnerIds(type: PoolOwnerType, ids: string[]): Promise<string[]>
  rng?: () => number
}) {
  const { repo } = deps
  const rng = deps.rng ?? Math.random

  async function requirePool(id: string): Promise<PoolDto> {
    const p = UUID.test(id) ? await repo.get(id) : null
    if (!p) throw new HttpError(404, 'not_found', 'Không tìm thấy kho')
    return p
  }

  return {
    list: () => repo.list(),
    listAssignments: () => repo.listAssignments(),

    async create(kind: PoolKind, name: string): Promise<PoolDto> {
      if (!POOL_KINDS.includes(kind))
        throw new HttpError(400, 'invalid_input', 'Loại kho không hợp lệ')
      return requirePool(await repo.create(kind, cleanName(name)))
    },

    async rename(id: string, name: string): Promise<PoolDto> {
      await requirePool(id)
      await repo.rename(id, cleanName(name))
      return requirePool(id)
    },

    async remove(id: string): Promise<void> {
      await requirePool(id)
      await repo.remove(id)
    },

    async listItems(id: string): Promise<PoolItemDto[]> {
      await requirePool(id)
      return repo.listItems(id)
    },

    /** Dán nhiều dòng một lần: bỏ dòng trống. */
    async addItems(id: string, texts: string[]): Promise<{ added: number }> {
      await requirePool(id)
      const clean = texts.map((t) => t.trim()).filter((t) => t !== '')
      return { added: await repo.addItems(id, clean) }
    },

    async removeItem(id: string, itemId: string): Promise<void> {
      await requirePool(id)
      if (UUID.test(itemId)) await repo.removeItem(id, itemId)
    },

    async assign(input: {
      ownerType: PoolOwnerType
      ownerId: string
      kind: PoolKind
      poolId: string | null
    }): Promise<void> {
      const found = await deps.existingOwnerIds(input.ownerType, [
        input.ownerId,
      ])
      if (!found.includes(input.ownerId)) {
        throw new HttpError(
          400,
          'not_found',
          `Không tìm thấy: ${input.ownerType}:${input.ownerId}`,
        )
      }
      if (input.poolId !== null) {
        const pool = await requirePool(input.poolId)
        if (pool.kind !== input.kind)
          throw new HttpError(400, 'invalid_input', 'Loại kho không khớp')
      }
      await repo.assign(
        input.ownerType,
        input.ownerId,
        input.kind,
        input.poolId,
      )
    },

    /**
     * Xem mục sẽ bốc cho từng trang trong MỘT lượt, mô phỏng xoay vòng trong bộ nhớ
     * (không ghi DB) để các trang chung kho nhận mục kế tiếp nhau.
     */
    async peekMany(
      pageIds: string[],
      kind: PoolKind,
    ): Promise<Record<string, { id: string; text: string } | null>> {
      const rounds = new Map<string, number>()
      const out: Record<string, { id: string; text: string } | null> = {}
      for (const pageId of pageIds) {
        const items = (await repo.getEffectiveItems(pageId, kind)).map((i) => ({
          ...i,
          usedRound: rounds.get(i.id) ?? i.usedRound,
        }))
        const picked = pickRotating(items, rng)
        const item = picked && items.find((i) => i.id === picked.id)
        if (!picked || !item) {
          out[pageId] = null
          continue
        }
        rounds.set(item.id, picked.newRound)
        out[pageId] = { id: item.id, text: renderSpintax(item.text, rng) }
      }
      return out
    },

    /** Kho sẽ bốc cho trang theo từng loại (trang → nhóm); loại không có kho ⇒ null. */
    async summaryForPage(
      pageId: string,
    ): Promise<
      Record<PoolKind, { poolName: string; itemCount: number } | null>
    > {
      const found = await deps.existingOwnerIds('page', [pageId])
      if (!found.includes(pageId))
        throw new HttpError(404, 'not_found', 'Không tìm thấy trang')
      const out = { caption: null, comment: null, link: null } as Record<
        PoolKind,
        { poolName: string; itemCount: number } | null
      >
      for (const kind of POOL_KINDS) {
        const pool = await repo.getEffectivePool(pageId, kind)
        out[kind] = pool
          ? { poolName: pool.name, itemCount: pool.itemCount }
          : null
      }
      return out
    },

    /** Tiêu thụ các mục đã dùng (create): used_round + 1, id đã xoá thì bỏ qua. */
    async consume(itemIds: string[]): Promise<void> {
      await repo.incrementUsed(
        [...new Set(itemIds)].filter((i) => UUID.test(i)),
      )
    },

    /** Bốc và đánh dấu đã dùng. Update trượt (chạy song song) ⇒ bốc lại, tối đa 3 lần. */
    async pick(pageId: string, kind: PoolKind): Promise<string | null> {
      for (let i = 0; i < MAX_TRIES; i++) {
        const items = await repo.getEffectiveItems(pageId, kind)
        const picked = pickRotating(items, rng)
        const item = picked && items.find((x) => x.id === picked.id)
        if (!picked || !item) return null
        if (await repo.markUsed(item.id, item.usedRound, picked.newRound))
          return renderSpintax(item.text, rng)
      }
      return null
    },
  }
}

export type PoolsService = ReturnType<typeof createPoolsService>
