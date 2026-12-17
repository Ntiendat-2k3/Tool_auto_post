import {
  type AssignmentMode,
  BIO_MAX_LENGTH,
  COMMENT_IMAGE_MODES,
  COMMENT_MODES,
  CONTENT_MODES,
  type CommentImageMode,
  type CommentMode,
  type ContentMode,
  composeCaptionWithLink,
  extractSeqFromFilename,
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
  EffectiveCommentConfig,
  EffectiveContentConfig,
  PoolItemRow,
  PoolOwnerType,
  PoolsRepository,
} from './pools.repository'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TRIES = 3
const MAX_ALL_POOL_ITEMS = 50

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

export type PickedPoolItem = {
  id: string
  text: string
  mediaId: string | null
  mediaPath: string | null
  seq: number | null
}

export type MediaCheckRow = {
  id: string
  kind: 'image' | 'video'
  deletedAt: Date | null
}

export type ImagePoolItemInput = {
  mediaId: string
  filename: string
  seq?: number | null
}

function cleanName(name: string): string {
  const n = name.trim()
  if (!n) throw new HttpError(400, 'invalid_input', 'Tên kho không được trống')
  return n
}

function cleanTexts(kind: PoolKind, input: string[] | string): string[] {
  const raw = typeof input === 'string' ? parsePoolBlocks(input) : input
  const trimmed = raw.map((t) => t.trim())
  validateBioTexts(kind, trimmed)
  return trimmed.filter((t) => t !== '')
}

function validateBioTexts(kind: PoolKind, texts: string[]): void {
  if (kind !== 'bio') return
  const index = texts.findIndex((text) => text.length > BIO_MAX_LENGTH)
  if (index !== -1) {
    throw new HttpError(
      400,
      'bio_too_long',
      `Mục ${index + 1} vượt quá ${BIO_MAX_LENGTH} ký tự`,
    )
  }
}

function validateStrategy(
  kind: PoolKind,
  strategy?: PoolStrategy,
): PoolStrategy {
  const resolved = strategy ?? 'random'
  if (!POOL_STRATEGIES.includes(resolved)) {
    throw new HttpError(400, 'invalid_input', 'Chiến lược kho không hợp lệ')
  }
  if ((kind === 'link' || kind === 'bio') && resolved === 'sequential') {
    throw new HttpError(
      400,
      'invalid_input',
      `Kho ${kind} chỉ hỗ trợ chiến lược ngẫu nhiên`,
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
  checkMedia?: (ids: string[]) => Promise<MediaCheckRow[]>
  deleteUnreferencedMedia?: (mediaIds: string[]) => Promise<void>
}) {
  const { repo } = deps
  const rng = deps.rng ?? Math.random

  async function cleanRemovedMedia(
    removed: string[] | undefined,
  ): Promise<void> {
    if (
      Array.isArray(removed) &&
      removed.length > 0 &&
      deps.deleteUnreferencedMedia
    ) {
      await deps.deleteUnreferencedMedia(removed)
    }
  }

  async function requirePool(id: string): Promise<PoolDto> {
    const p = UUID.test(id) ? await repo.get(id) : null
    if (!p) throw new HttpError(404, 'not_found', 'Không tìm thấy kho')
    return p
  }

  async function requirePoolOfKind(
    id: string,
    kind: PoolKind,
    mismatchMessage = 'Loại kho không khớp',
  ): Promise<PoolDto> {
    const pool = await requirePool(id)
    if (pool.kind !== kind) {
      throw new HttpError(400, 'invalid_input', mismatchMessage)
    }
    return pool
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

  function validateCount(
    value: number | null | undefined,
    label: string,
  ): number | null {
    if (value === undefined || value === null) return null
    if (!Number.isSafeInteger(value) || value < 1 || value > 20) {
      throw new HttpError(400, 'invalid_input', `${label} phải từ 1 đến 20`)
    }
    return value
  }

  type NormalizedAssignment = {
    poolId: string | null
    mode: AssignmentMode | null
    linkPoolId: string | null
    commentCount?: number | null
    imageMode?: CommentImageMode | null
    imagePoolId?: string | null
    imageCount?: number | null
  }

  async function normalizeCommentAssignment(input: {
    poolId: string | null
    mode?: AssignmentMode | null
    linkPoolId?: string | null
    commentCount?: number | null
    imageMode?: CommentImageMode | null
    imagePoolId?: string | null
    imageCount?: number | null
  }): Promise<NormalizedAssignment> {
    if (input.linkPoolId !== undefined && input.linkPoolId !== null) {
      throw new HttpError(
        400,
        'invalid_input',
        'Kho comment không hỗ trợ gắn kho link trực tiếp',
      )
    }
    const imageMode = input.imageMode ?? null
    if (imageMode !== null && !COMMENT_IMAGE_MODES.includes(imageMode)) {
      throw new HttpError(
        400,
        'invalid_input',
        'Chế độ ảnh comment không hợp lệ',
      )
    }
    if (
      input.mode !== undefined &&
      input.mode !== null &&
      !COMMENT_MODES.includes(input.mode as CommentMode)
    ) {
      throw new HttpError(400, 'invalid_input', 'Chế độ bình luận không hợp lệ')
    }
    const commentCount = validateCount(input.commentCount, 'Số comment/bài')
    const imageCount = validateCount(input.imageCount, 'Số ảnh/bài')
    const imagePoolId = input.imagePoolId ?? null

    if (imageMode === 'stt') {
      if (!imagePoolId) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ ảnh khớp STT cần chọn kho ảnh comment',
        )
      }
      await requirePoolOfKind(
        imagePoolId,
        'comment_image',
        'Kho ảnh đính kèm phải là kho ảnh comment',
      )
      if (input.mode !== 'sequential' || !input.poolId) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ ảnh khớp STT bắt buộc chế độ chữ sequential và chọn kho comment',
        )
      }
      await requirePoolOfKind(input.poolId, 'comment')
      return {
        poolId: input.poolId,
        mode: 'sequential',
        linkPoolId: null,
        commentCount: null,
        imageMode: 'stt',
        imagePoolId,
        imageCount: null,
      }
    }

    if (imageMode === 'folder_named' || imageMode === 'folder_silent') {
      if (!imagePoolId) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ ảnh theo thư mục cần chọn kho ảnh comment',
        )
      }
      await requirePoolOfKind(
        imagePoolId,
        'comment_image',
        'Kho ảnh đính kèm phải là kho ảnh comment',
      )
      return {
        poolId: null,
        mode: null,
        linkPoolId: null,
        commentCount: null,
        imageMode,
        imagePoolId,
        imageCount: imageCount ?? 1,
      }
    }

    // imageMode === null
    if (input.mode === undefined && input.poolId !== null) {
      const pool = await requirePoolOfKind(input.poolId, 'comment')
      const inferredMode: CommentMode =
        pool.strategy === 'sequential' ? 'sequential' : 'random'
      return {
        poolId: input.poolId,
        mode: inferredMode,
        linkPoolId: null,
        commentCount:
          inferredMode === 'random'
            ? input.commentCount === undefined
              ? 1
              : commentCount
            : null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }
    }

    const mode = input.mode ?? null
    if (mode === null) {
      if (input.poolId !== null) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chế độ kế thừa không được chọn kèm kho',
        )
      }
      return {
        poolId: null,
        mode: null,
        linkPoolId: null,
        commentCount: null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }
    }

    if (mode === 'none' || mode === 'filename') {
      return {
        poolId: null,
        mode,
        linkPoolId: null,
        commentCount: null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }
    }

    if (!input.poolId) {
      throw new HttpError(
        400,
        'invalid_input',
        'Chế độ này cần chọn một kho comment',
      )
    }
    await requirePoolOfKind(input.poolId, 'comment')
    return {
      poolId: input.poolId,
      mode,
      linkPoolId: null,
      commentCount: mode === 'random' ? commentCount : null,
      imageMode: null,
      imagePoolId: null,
      imageCount: null,
    }
  }

  async function normalizeAssignment(
    input: Omit<AssignPoolInput, 'ownerType' | 'ownerId'>,
  ): Promise<NormalizedAssignment> {
    if (!POOL_KINDS.includes(input.kind)) {
      throw new HttpError(400, 'invalid_input', 'Loại kho không hợp lệ')
    }
    if (input.kind === 'bio') {
      throw new HttpError(
        400,
        'invalid_input',
        'Không thể gán trực tiếp kho bio',
      )
    }
    if (input.kind === 'comment_image') {
      throw new HttpError(
        400,
        'invalid_input',
        'Không thể gán trực tiếp kho ảnh comment; hãy chọn trong cấu hình Comment',
      )
    }
    if (input.kind === 'comment') {
      return normalizeCommentAssignment(input)
    }

    const hasCommentFields =
      input.commentCount != null ||
      input.imageMode != null ||
      input.imagePoolId != null ||
      input.imageCount != null
    if (hasCommentFields) {
      throw new HttpError(
        400,
        'invalid_input',
        'Chỉ kho comment hỗ trợ cấu hình nhiều tầng và ảnh kèm',
      )
    }

    const mode = input.mode ?? null
    const linkPoolId = input.linkPoolId ?? null

    if (input.kind === 'link') {
      if (mode !== null) {
        throw new HttpError(
          400,
          'invalid_input',
          'Chỉ kho caption/comment hỗ trợ chế độ nội dung',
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
        await requirePoolOfKind(input.poolId, 'link')
      }
      return { poolId: input.poolId, mode: null, linkPoolId: null }
    }

    // kind === 'caption'
    if (mode !== null && !CONTENT_MODES.includes(mode as ContentMode)) {
      throw new HttpError(400, 'invalid_input', 'Chế độ nội dung không hợp lệ')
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
      const pool = await requirePoolOfKind(input.poolId, 'caption')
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
      await requirePoolOfKind(
        linkPoolId,
        'link',
        'Kho liên kết phải là kho link',
      )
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
    await requirePoolOfKind(input.poolId, 'caption')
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

  function toPickedItem(
    item: PoolItemRow,
    raw: boolean,
    useRng: () => number,
  ): PickedPoolItem {
    return {
      id: item.id,
      text: raw ? item.text : renderSpintax(item.text, useRng),
      mediaId: item.mediaId ?? null,
      mediaPath: item.mediaPath ?? null,
      seq: item.seq ?? null,
    }
  }

  function createInMemoryPicker(useRng: () => number = rng) {
    const rounds = new Map<string, number>()
    return (poolItems: PoolItemRow[]) => {
      const adjusted = poolItems.map((i) => ({
        ...i,
        usedRound: rounds.get(i.id) ?? i.usedRound,
      }))
      const picked = pickRotating(adjusted, useRng)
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
          if (
            pool.kind === 'link' ||
            pool.kind === 'comment_image' ||
            pool.kind === 'bio'
          ) {
            throw new HttpError(
              400,
              'invalid_input',
              'Loại kho này không thể gắn thêm kho link',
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
      await cleanRemovedMedia(await repo.remove(id))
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
      const pool = await requirePool(id)
      if (pool.kind === 'comment_image') {
        throw new HttpError(
          400,
          'invalid_input',
          'Kho ảnh comment không hỗ trợ thêm mục chữ',
        )
      }
      const clean = cleanTexts(pool.kind, texts)
      return { added: await repo.addItems(id, clean) }
    },

    async replaceItems(
      id: string,
      texts: string[] | string,
    ): Promise<{ added: number; total: number }> {
      const pool = await requirePool(id)
      if (pool.kind === 'comment_image') {
        throw new HttpError(
          400,
          'invalid_input',
          'Kho ảnh comment không hỗ trợ thay thế mục chữ',
        )
      }
      const clean = cleanTexts(pool.kind, texts)
      const added = await repo.replaceItems(id, clean)
      return { added, total: added }
    },

    async addImageItems(
      id: string,
      items: ImagePoolItemInput[],
      checkMediaOverride?: (ids: string[]) => Promise<MediaCheckRow[]>,
    ): Promise<{ added: number }> {
      const pool = await requirePoolOfKind(
        id,
        'comment_image',
        'Chỉ kho ảnh comment mới hỗ trợ thêm mục ảnh',
      )
      if (items.length === 0) return { added: 0 }

      for (const item of items) {
        if (!UUID.test(item.mediaId)) {
          throw new HttpError(400, 'invalid_input', 'mediaId không hợp lệ')
        }
        if (!item.filename.trim()) {
          throw new HttpError(
            400,
            'invalid_input',
            'Tên tệp ảnh không được trống',
          )
        }
      }

      const repoCheckMedia = repo.checkMedia
      const checker =
        checkMediaOverride ??
        deps.checkMedia ??
        (repoCheckMedia ? (ids: string[]) => repoCheckMedia(ids) : null)
      if (checker) {
        const rows = await checker(items.map((i) => i.mediaId))
        const byId = new Map(rows.map((r) => [r.id, r]))
        for (const item of items) {
          const m = byId.get(item.mediaId)
          if (!m) {
            throw new HttpError(
              400,
              'invalid_input',
              `Không tìm thấy media ${item.mediaId}`,
            )
          }
          if (m.kind !== 'image') {
            throw new HttpError(
              400,
              'invalid_input',
              'Ảnh comment chỉ hỗ trợ media loại image',
            )
          }
          if (m.deletedAt !== null) {
            throw new HttpError(
              400,
              'invalid_input',
              `Media ${item.mediaId} đã bị xóa`,
            )
          }
        }
      }

      const isSequential = pool.strategy === 'sequential'
      const seenSeq = new Set<number>()
      const prepared: Array<{
        mediaId: string
        text: string
        seq: number | null
      }> = []

      for (const item of items) {
        const text = item.filename.trim()
        if (!isSequential) {
          prepared.push({ mediaId: item.mediaId, text, seq: null })
          continue
        }
        const seq =
          item.seq !== undefined && item.seq !== null
            ? item.seq
            : extractSeqFromFilename(text)
        if (seq === null || !Number.isSafeInteger(seq) || seq < 1) {
          throw new HttpError(
            400,
            'invalid_input',
            `Thiếu STT nguyên dương ở đầu tên tệp ảnh "${text}"`,
          )
        }
        if (seenSeq.has(seq)) {
          throw new HttpError(
            409,
            'duplicate_seq',
            `Trùng STT trong danh sách ảnh: ${seq}`,
          )
        }
        seenSeq.add(seq)
        prepared.push({ mediaId: item.mediaId, text, seq })
      }

      if (!repo.insertImageItems) {
        throw new Error('Repository không hỗ trợ insertImageItems')
      }
      try {
        const added = await repo.insertImageItems(id, prepared)
        return { added }
      } catch (err) {
        if (isPgUniqueViolation(err)) {
          throw new HttpError(409, 'duplicate_seq', 'Trùng STT trong cùng kho')
        }
        throw err
      }
    },

    async importSequential(
      id: string,
      input: SequentialItemInput[] | { rawText: string; format: 'txt' | 'csv' },
      mode: 'append' | 'replace',
    ): Promise<{ added: number; updated: number; total: number }> {
      const pool = await requirePool(id)
      if (
        pool.kind === 'link' ||
        pool.kind === 'comment_image' ||
        pool.kind === 'bio'
      ) {
        throw new HttpError(
          400,
          'invalid_input',
          'Loại kho này không hỗ trợ import theo STT',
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
        // Bản nháp có thể dùng STT đã cũ. Chỉ nhập tệp mới được ghi đè.
        const operation =
          mode === 'append' && Array.isArray(input) ? 'insert' : mode
        return await repo.importSequential(id, items, operation)
      } catch (err) {
        if (isPgUniqueViolation(err)) {
          throw new HttpError(409, 'duplicate_seq', 'Trùng STT trong cùng kho')
        }
        throw err
      }
    },

    async clearItems(id: string): Promise<void> {
      await requirePool(id)
      await cleanRemovedMedia(await repo.clearItems(id))
    },

    async removeItem(id: string, itemId: string): Promise<void> {
      await requirePool(id)
      if (UUID.test(itemId)) {
        await cleanRemovedMedia(await repo.removeItem(id, itemId))
      }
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

    async getEffectiveCommentConfig(
      pageId: string,
    ): Promise<EffectiveCommentConfig> {
      if (typeof repo.getEffectiveCommentConfig === 'function') {
        return repo.getEffectiveCommentConfig(pageId)
      }
      const pool = await repo.getEffectivePool(pageId, 'comment')
      const mode: CommentMode | null = pool
        ? pool.strategy === 'sequential'
          ? 'sequential'
          : 'random'
        : null
      return {
        mode,
        pool,
        commentCount: mode === 'random' ? 1 : null,
        imageMode: null,
        imagePool: null,
        imageCount: null,
        linkedLinkPool: null,
      }
    },

    getEffectivePool(pageId: string, kind: PoolKind): Promise<PoolDto | null> {
      return repo.getEffectivePool(pageId, kind)
    },

    getItemBySeq(poolId: string, seq: number): Promise<PoolItemRow | null> {
      if (!Number.isSafeInteger(seq) || seq < 1) return Promise.resolve(null)
      return repo.getItemBySeq(poolId, seq)
    },

    /** Bốc đúng mục có seq khớp (không fallback random), tăng used_round và trả bản ghi thô. */
    async pickSequentialItem(
      poolId: string,
      seq: number,
    ): Promise<PickedPoolItem | null> {
      if (!Number.isSafeInteger(seq) || seq < 1) return null
      for (let i = 0; i < MAX_TRIES; i++) {
        const item = await repo.getItemBySeq(poolId, seq)
        if (!item) return null
        if (await repo.markUsed(item.id, item.usedRound, item.usedRound + 1)) {
          return toPickedItem(item, true, rng)
        }
      }
      return null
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
     * Bốc nhiều mục từ một kho và tăng `used_round`.
     * - `count === null`: bốc tối đa `Math.min(items.length, 50)` mục không trùng theo thứ tự `usedRound`.
     * - `count = N`: bốc `N` lượt xoay vòng (có thể lặp lại sau khi hết vòng nếu `N > items.length`).
     */
    async pickManyFromPool(
      poolId: string,
      count: number | null,
      opts?: { raw?: boolean },
    ): Promise<PickedPoolItem[]> {
      const raw = opts?.raw ?? false
      if (count !== null && count <= 0) return []
      const initial = await repo.getPoolItems(poolId)
      if (initial.length === 0) return []

      const out: PickedPoolItem[] = []
      if (count === null) {
        const limit = Math.min(initial.length, MAX_ALL_POOL_ITEMS)
        const chosenIds = new Set<string>()
        for (let step = 0; step < limit; step++) {
          for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
            const current = await repo.getPoolItems(poolId)
            const remaining = current.filter((x) => !chosenIds.has(x.id))
            const picked = pickRotating(remaining, rng)
            const item = picked && remaining.find((x) => x.id === picked.id)
            if (!picked || !item) break
            if (await repo.markUsed(item.id, item.usedRound, picked.newRound)) {
              chosenIds.add(item.id)
              out.push(toPickedItem(item, raw, rng))
              break
            }
          }
        }
        return out
      }

      for (let step = 0; step < count; step++) {
        for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
          const current = await repo.getPoolItems(poolId)
          const picked = pickRotating(current, rng)
          const item = picked && current.find((x) => x.id === picked.id)
          if (!picked || !item) break
          if (await repo.markUsed(item.id, item.usedRound, picked.newRound)) {
            out.push(toPickedItem(item, raw, rng))
            break
          }
        }
      }
      return out
    },

    /**
     * Xem trước nhiều mục sẽ bốc từ một kho mà không ghi DB.
     * - `count === null`: tối đa `Math.min(items.length, 50)` mục không trùng theo thứ tự `usedRound`.
     * - `count = N`: `N` lượt xoay vòng mô phỏng trong bộ nhớ.
     */
    async peekManyFromPool(
      poolId: string,
      count: number | null,
      rngOrOpts?: (() => number) | { raw?: boolean },
      maybeOpts?: { raw?: boolean },
    ): Promise<PickedPoolItem[]> {
      const useRng = typeof rngOrOpts === 'function' ? rngOrOpts : rng
      const opts = typeof rngOrOpts === 'function' ? maybeOpts : rngOrOpts
      const raw = opts?.raw ?? false
      if (count !== null && count <= 0) return []
      const items = await repo.getPoolItems(poolId)
      if (items.length === 0) return []

      const out: PickedPoolItem[] = []
      if (count === null) {
        const limit = Math.min(items.length, MAX_ALL_POOL_ITEMS)
        const chosenIds = new Set<string>()
        for (let step = 0; step < limit; step++) {
          const remaining = items.filter((x) => !chosenIds.has(x.id))
          const picked = pickRotating(remaining, useRng)
          const item = picked && remaining.find((x) => x.id === picked.id)
          if (!picked || !item) break
          chosenIds.add(item.id)
          out.push(toPickedItem(item, raw, useRng))
        }
        return out
      }

      const pickInMemory = createInMemoryPicker(useRng)
      for (let step = 0; step < count; step++) {
        const item = pickInMemory(items)
        if (!item) break
        out.push(toPickedItem(item, raw, useRng))
      }
      return out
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
      commentMode: CommentMode | null
      commentCount: number | null
      imageMode: CommentImageMode | null
      imagePoolName: string | null
      imageCount: number | null
    }> {
      const found = await deps.existingOwnerIds('page', [pageId])
      if (!found.includes(pageId)) {
        throw new HttpError(404, 'not_found', 'Không tìm thấy trang')
      }

      const config =
        typeof repo.getEffectiveContentConfig === 'function'
          ? await repo.getEffectiveContentConfig(pageId)
          : null
      const commentConfig =
        typeof repo.getEffectiveCommentConfig === 'function'
          ? await repo.getEffectiveCommentConfig(pageId)
          : null

      const captionPool = config
        ? config.pool
        : await repo.getEffectivePool(pageId, 'caption')
      const commentPool = commentConfig
        ? commentConfig.pool
        : await repo.getEffectivePool(pageId, 'comment')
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
        commentMode: commentConfig?.mode ?? null,
        commentCount: commentConfig?.commentCount ?? null,
        imageMode: commentConfig?.imageMode ?? null,
        imagePoolName: commentConfig?.imagePool?.name ?? null,
        imageCount: commentConfig?.imageCount ?? null,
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
