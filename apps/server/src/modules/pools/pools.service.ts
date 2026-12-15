import {
  CONTENT_MODES,
  type ContentMode,
  composeCaptionWithLink,
  POOL_KINDS,
  POOL_STRATEGIES,
  type PoolDto,
  type PoolItemDto,
  type PoolKind,
  type PoolStrategy,
  parsePoolBlocks,
  parseSequentialImport,
  renderSpintax,
  type SequentialItemInput,
} from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import { pickRotating } from './pick-rotating'
import type {
  AssignBulkInput,
  AssignPoolInput,
  EffectiveContentConfig,
  PoolItemRow,
  PoolOwnerType,
  PoolsRepository,
} from './pools.repository'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TRIES = 3

/**
 * Kiểm tra chuỗi template thô có chứa placeholder `{link}` chưa bị escape bằng `\` hay không
 * (tránh false-positive với `\{link\}` và xử lý đúng `\\{link}`).
 */
export function hasUnescapedLinkPlaceholder(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i++
      continue
    }
    if (text.startsWith('{link}', i)) return true
  }
  return false
}

export type PeekedPoolItem = {
  id: string
  text: string
  baseText?: string
  linkItemId?: string | null
  linkedLinkPoolId?: string | null
}

function cleanName(name: string): string {
  const n = name.trim()
  if (!n) throw new HttpError(400, 'invalid_input', 'Tên kho không được trống')
  return n
}

function cleanTexts(input: string[] | string): string[] {
  const raw = typeof input === 'string' ? parsePoolBlocks(input) : input
  return raw.map((t) => t.trim()).filter((t) => t !== '')
}

function validateStrategy(
  kind: PoolKind,
  strategy?: PoolStrategy,
): PoolStrategy {
  const resolved = strategy ?? 'random'
  if (!POOL_STRATEGIES.includes(resolved)) {
    throw new HttpError(400, 'invalid_input', 'Chiến lược kho không hợp lệ')
  }
  if (kind === 'link' && resolved === 'sequential') {
    throw new HttpError(
      400,
      'invalid_input',
      'Kho link chỉ hỗ trợ chiến lược ngẫu nhiên',
    )
  }
  return resolved
}

function parseSequentialInput(
  input: SequentialItemInput[] | { rawText: string; format: 'txt' | 'csv' },
): SequentialItemInput[] {
  if (!Array.isArray(input)) {
    const parsed = parseSequentialImport(input.rawText, input.format)
    if (!parsed.ok) {
      throw new HttpError(400, 'invalid_input', parsed.message)
    }
    return parsed.items
  }
  const seen = new Set<number>()
  const out: SequentialItemInput[] = []
  for (const item of input) {
    if (!Number.isSafeInteger(item.seq) || item.seq < 1) {
      throw new HttpError(
        400,
        'invalid_input',
        'STT phải là số nguyên dương (>= 1)',
      )
    }
    const text = item.text.trim()
    if (!text) {
      throw new HttpError(400, 'invalid_input', 'Nội dung mục không được trống')
    }
    if (seen.has(item.seq)) {
      throw new HttpError(
        409,
        'duplicate_seq',
        `Trùng STT trong danh sách import: ${item.seq}`,
      )
    }
    seen.add(item.seq)
    out.push({ seq: item.seq, text })
  }
  return out
}

function isPgUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null
  return (e?.code ?? e?.cause?.code) === '23505'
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

  async function requireOwners(ownerType: PoolOwnerType, ownerIds: string[]) {
    if (ownerIds.length === 0) return
    const found = await deps.existingOwnerIds(ownerType, ownerIds)
    const missing = ownerIds.find((id) => !found.includes(id))
    if (missing) {
      throw new HttpError(
        400,
        'not_found',
        `Không tìm thấy: ${ownerType}:${missing}`,
      )
    }
  }

  async function normalizeAssignment(input: {
    kind: PoolKind
    poolId: string | null
    mode?: ContentMode | null
    linkPoolId?: string | null
  }): Promise<{
    poolId: string | null
    mode: ContentMode | null
    linkPoolId: string | null
  }> {
    if (!POOL_KINDS.includes(input.kind)) {
      throw new HttpError(400, 'invalid_input', 'Loại kho không hợp lệ')
    }
    const mode = input.mode ?? null
    if (mode !== null && !CONTENT_MODES.includes(mode)) {
      throw new HttpError(400, 'invalid_input', 'Chế độ nội dung không hợp lệ')
    }
    const linkPoolId = input.linkPoolId ?? null

    if (input.kind !== 'caption') {
      if (mode !== null) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chỉ kho caption hỗ trợ chế độ nội dung',
        )
      }
      if (linkPoolId !== null) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chỉ kho caption hỗ trợ gắn kho link',
        )
      }
      if (input.poolId !== null) {
        const pool = await requirePool(input.poolId)
        if (pool.kind !== input.kind) {
          throw new HttpError(400, 'invalid_input', 'Loại kho không khớp')
        }
      }
      return { poolId: input.poolId, mode: null, linkPoolId: null }
    }

    if (mode === null) {
      if (linkPoolId !== null) {
        throw new HttpError(
          400,
          'invalid_input',
          'Không thể gắn kho link khi bỏ cấu hình',
        )
      }
      if (input.poolId === null) {
        return { poolId: null, mode: null, linkPoolId: null }
      }
      if (input.mode === null) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ kế thừa không được chọn kèm kho',
        )
      }
      const pool = await requirePool(input.poolId)
      if (pool.kind !== 'caption') {
        throw new HttpError(400, 'invalid_input', 'Loại kho không khớp')
      }
      return {
        poolId: input.poolId,
        mode: pool.strategy === 'sequential' ? 'sequential' : 'random',
        linkPoolId: null,
      }
    }

    if (mode === 'filename') {
      if (input.poolId !== null) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ tên tệp không dùng kho caption',
        )
      }
      if (linkPoolId !== null) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ tên tệp không dùng kho link',
        )
      }
      return { poolId: null, mode: 'filename', linkPoolId: null }
    }

    if (mode === 'filename_link' || mode === 'filename_link_inline') {
      if (input.poolId !== null) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ tên tệp + link không dùng kho caption',
        )
      }
      if (!linkPoolId) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ tên tệp + link cần chọn kho link',
        )
      }
      const lp = await requirePool(linkPoolId)
      if (lp.kind !== 'link') {
        throw new HttpError(
          400,
          'invalid_input',
          'Kho liên kết phải là kho link',
        )
      }
      return { poolId: null, mode, linkPoolId }
    }

    if (linkPoolId !== null) {
      throw new HttpError(
        400,
        'invalid_input',
        'Chế độ chọn từ kho không nhận linkPoolId trực tiếp',
      )
    }
    if (!input.poolId) {
      throw new HttpError(
        400,
        'invalid_input',
        'Chế độ này cần chọn một kho caption',
      )
    }
    const pool = await requirePool(input.poolId)
    if (pool.kind !== 'caption') {
      throw new HttpError(400, 'invalid_input', 'Loại kho không khớp')
    }
    return { poolId: input.poolId, mode, linkPoolId: null }
  }

  async function pickRotatingFrom(
    fetchItems: () => Promise<PoolItemRow[]>,
    raw = false,
  ): Promise<string | null> {
    for (let i = 0; i < MAX_TRIES; i++) {
      const items = await fetchItems()
      const picked = pickRotating(items, rng)
      const item = picked && items.find((x) => x.id === picked.id)
      if (!picked || !item) return null
      if (await repo.markUsed(item.id, item.usedRound, picked.newRound)) {
        return raw ? item.text : renderSpintax(item.text, rng)
      }
    }
    return null
  }

  function createInMemoryPicker() {
    const rounds = new Map<string, number>()
    return (poolItems: PoolItemRow[]) => {
      const adjusted = poolItems.map((i) => ({
        ...i,
        usedRound: rounds.get(i.id) ?? i.usedRound,
      }))
      const picked = pickRotating(adjusted, rng)
      const item = picked && adjusted.find((i) => i.id === picked.id)
      if (!picked || !item) return null
      rounds.set(item.id, picked.newRound)
      return item
    }
  }

  return {
    list: () => repo.list(),
    listAssignments: () => repo.listAssignments(),

    async create(
      kind: PoolKind,
      name: string,
      strategy?: PoolStrategy,
    ): Promise<PoolDto> {
      if (!POOL_KINDS.includes(kind)) {
        throw new HttpError(400, 'invalid_input', 'Loại kho không hợp lệ')
      }
      const resolvedStrategy = validateStrategy(kind, strategy)
      return requirePool(
        await repo.create(kind, cleanName(name), resolvedStrategy),
      )
    },

    async rename(id: string, name: string): Promise<PoolDto> {
      await requirePool(id)
      await repo.rename(id, cleanName(name))
      return requirePool(id)
    },

    async update(
      id: string,
      patch: {
        name?: string
        strategy?: PoolStrategy
        linkedLinkPoolId?: string | null
      },
    ): Promise<PoolDto> {
      const pool = await requirePool(id)
      const next: {
        name?: string
        strategy?: PoolStrategy
        linkedLinkPoolId?: string | null
      } = {}

      if (patch.name !== undefined) {
        next.name = cleanName(patch.name)
      }
      if (patch.strategy !== undefined) {
        next.strategy = validateStrategy(pool.kind, patch.strategy)
      }
      if (patch.linkedLinkPoolId !== undefined) {
        if (patch.linkedLinkPoolId !== null) {
          if (pool.kind === 'link') {
            throw new HttpError(
              400,
              'invalid_input',
              'Kho link không thể gắn thêm kho link khác',
            )
          }
          const target = await requirePool(patch.linkedLinkPoolId)
          if (target.kind !== 'link') {
            throw new HttpError(
              400,
              'invalid_input',
              'Kho liên kết phải là kho loại link',
            )
          }
        }
        next.linkedLinkPoolId = patch.linkedLinkPoolId
      }

      await repo.update(id, next)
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
    async addItems(
      id: string,
      texts: string[] | string,
    ): Promise<{ added: number }> {
      await requirePool(id)
      return { added: await repo.addItems(id, cleanTexts(texts)) }
    },

    async replaceItems(
      id: string,
      texts: string[] | string,
    ): Promise<{ added: number; total: number }> {
      await requirePool(id)
      const clean = cleanTexts(texts)
      const added = await repo.replaceItems(id, clean)
      return { added, total: added }
    },

    async importSequential(
      id: string,
      input: SequentialItemInput[] | { rawText: string; format: 'txt' | 'csv' },
      mode: 'append' | 'replace',
    ): Promise<{ added: number; updated: number; total: number }> {
      const pool = await requirePool(id)
      if (pool.kind === 'link') {
        throw new HttpError(
          400,
          'invalid_input',
          'Kho link không hỗ trợ import theo STT',
        )
      }
      if (mode !== 'append' && mode !== 'replace') {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ import phải là append hoặc replace',
        )
      }
      const items = parseSequentialInput(input)
      try {
        return await repo.importSequential(id, items, mode)
      } catch (err) {
        if (isPgUniqueViolation(err)) {
          throw new HttpError(409, 'duplicate_seq', 'Trùng STT trong cùng kho')
        }
        throw err
      }
    },

    async clearItems(id: string): Promise<void> {
      await requirePool(id)
      await repo.clearItems(id)
    },

    async removeItem(id: string, itemId: string): Promise<void> {
      await requirePool(id)
      if (UUID.test(itemId)) await repo.removeItem(id, itemId)
    },

    async assign(input: AssignPoolInput): Promise<void> {
      await requireOwners(input.ownerType, [input.ownerId])
      const normalized = await normalizeAssignment(input)
      await repo.assign({
        ownerType: input.ownerType,
        ownerId: input.ownerId,
        kind: input.kind,
        ...normalized,
      })
    },

    async assignBulk(input: AssignBulkInput): Promise<void> {
      const uniqueIds = [...new Set(input.ownerIds)]
      await requireOwners(input.ownerType, uniqueIds)
      const normalized = await normalizeAssignment(input)
      await repo.assignBulk({
        ownerType: input.ownerType,
        ownerIds: uniqueIds,
        kind: input.kind,
        ...normalized,
      })
    },

    getEffectiveContentConfig(pageId: string): Promise<EffectiveContentConfig> {
      return repo.getEffectiveContentConfig(pageId)
    },

    getEffectivePool(pageId: string, kind: PoolKind): Promise<PoolDto | null> {
      return repo.getEffectivePool(pageId, kind)
    },

    getItemBySeq(poolId: string, seq: number): Promise<PoolItemRow | null> {
      if (!Number.isSafeInteger(seq) || seq < 1) return Promise.resolve(null)
      return repo.getItemBySeq(poolId, seq)
    },

    /** Bốc đúng mục có seq khớp (không fallback random) và tăng used_round. */
    async pickSequential(poolId: string, seq: number): Promise<string | null> {
      if (!Number.isSafeInteger(seq) || seq < 1) return null
      for (let i = 0; i < MAX_TRIES; i++) {
        const item = await repo.getItemBySeq(poolId, seq)
        if (!item) return null
        if (await repo.markUsed(item.id, item.usedRound, item.usedRound + 1)) {
          return renderSpintax(item.text, rng)
        }
      }
      return null
    },

    /** Bốc xoay vòng trực tiếp từ một kho cụ thể (ví dụ Link Pool gắn kèm). */
    async pickFromPool(poolId: string): Promise<string | null> {
      return pickRotatingFrom(() => repo.getPoolItems(poolId))
    },

    /**
     * Xem mục sẽ bốc cho từng trang trong MỘT lượt, mô phỏng xoay vòng trong bộ nhớ
     * (không ghi DB) để các trang chung kho nhận mục kế tiếp nhau.
     * Khi `opts.raw = true`: giữ nguyên template `comment` chưa render và trả kèm `baseText` (pre-link) / `linkedLinkPoolId`.
     */
    async peekMany(
      pageIds: string[],
      kind: PoolKind,
      opts?: { raw?: boolean },
    ): Promise<Record<string, PeekedPoolItem | null>> {
      const pickInMemory = createInMemoryPicker()
      const out: Record<string, PeekedPoolItem | null> = {}

      for (const pageId of pageIds) {
        if (
          kind === 'caption' &&
          typeof repo.getEffectiveContentConfig === 'function'
        ) {
          const config = await repo.getEffectiveContentConfig(pageId)
          if (config.mode !== 'random' || !config.pool) {
            out[pageId] = null
            continue
          }
          const item = pickInMemory(await repo.getPoolItems(config.pool.id))
          if (!item) {
            out[pageId] = null
            continue
          }
          const baseText = renderSpintax(item.text, rng)
          let text = baseText
          let linkItemId: string | undefined
          if (config.linkPool) {
            const linkItem = pickInMemory(
              await repo.getPoolItems(config.linkPool.id),
            )
            if (linkItem) {
              const renderedLink = renderSpintax(linkItem.text, rng)
              text = composeCaptionWithLink(baseText, renderedLink, false)
              linkItemId = linkItem.id
            }
          }
          out[pageId] = {
            id: item.id,
            text,
            ...(opts?.raw ? { baseText } : {}),
            ...(linkItemId ? { linkItemId } : {}),
          }
          continue
        }

        const item = pickInMemory(await repo.getEffectiveItems(pageId, kind))
        if (!item) {
          out[pageId] = null
          continue
        }
        if (opts?.raw && kind === 'comment') {
          const pool =
            typeof repo.getEffectivePool === 'function'
              ? await repo.getEffectivePool(pageId, 'comment')
              : null
          out[pageId] = {
            id: item.id,
            text: item.text,
            ...(pool?.linkedLinkPoolId
              ? { linkedLinkPoolId: pool.linkedLinkPoolId }
              : {}),
          }
          continue
        }
        out[pageId] = { id: item.id, text: renderSpintax(item.text, rng) }
      }
      return out
    },

    /** Xem mục sẽ bốc theo từng `poolId` chỉ định (dùng cho Link Pool gắn kèm Comment Pool). */
    async peekFromPools(
      poolIdsByPage: Record<string, string>,
    ): Promise<Record<string, { id: string; text: string } | null>> {
      const pickInMemory = createInMemoryPicker()
      const out: Record<string, { id: string; text: string } | null> = {}
      for (const [pageId, poolId] of Object.entries(poolIdsByPage)) {
        const item = pickInMemory(await repo.getPoolItems(poolId))
        out[pageId] = item
          ? { id: item.id, text: renderSpintax(item.text, rng) }
          : null
      }
      return out
    },

    /** Kho sẽ bốc cho trang theo từng loại (trang → nhóm); loại không có kho ⇒ null. */
    async summaryForPage(pageId: string): Promise<{
      caption: { poolName: string; itemCount: number } | null
      comment: { poolName: string; itemCount: number } | null
      link: { poolName: string; itemCount: number } | null
      contentMode: ContentMode | null
      linkedLinkPoolName: string | null
    }> {
      const found = await deps.existingOwnerIds('page', [pageId])
      if (!found.includes(pageId)) {
        throw new HttpError(404, 'not_found', 'Không tìm thấy trang')
      }

      const config =
        typeof repo.getEffectiveContentConfig === 'function'
          ? await repo.getEffectiveContentConfig(pageId)
          : null

      const captionPool = config
        ? config.pool
        : await repo.getEffectivePool(pageId, 'caption')
      const commentPool = await repo.getEffectivePool(pageId, 'comment')
      const linkPool = await repo.getEffectivePool(pageId, 'link')

      return {
        caption: captionPool
          ? { poolName: captionPool.name, itemCount: captionPool.itemCount }
          : null,
        comment: commentPool
          ? { poolName: commentPool.name, itemCount: commentPool.itemCount }
          : null,
        link: linkPool
          ? { poolName: linkPool.name, itemCount: linkPool.itemCount }
          : null,
        contentMode: config?.mode ?? null,
        linkedLinkPoolName: config?.linkPool?.name ?? null,
      }
    },

    /** Tiêu thụ các mục đã dùng (create): used_round + 1, id đã xoá thì bỏ qua. */
    async consume(itemIds: string[]): Promise<void> {
      await repo.incrementUsed(
        [...new Set(itemIds)].filter((i) => UUID.test(i)),
      )
    },

    /** Bốc và đánh dấu đã dùng. Update trượt (chạy song song) ⇒ bốc lại, tối đa 3 lần. */
    async pick(
      pageId: string,
      kind: PoolKind,
      opts?: { raw?: boolean },
    ): Promise<string | null> {
      return pickRotatingFrom(
        () => repo.getEffectiveItems(pageId, kind),
        opts?.raw,
      )
    },
  }
}

export type PoolsService = ReturnType<typeof createPoolsService>
