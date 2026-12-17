import type {
  AssignmentMode,
  CommentImageMode,
  CommentMode,
  ContentMode,
  PoolAssignmentDto,
  PoolDto,
  PoolItemDto,
  PoolKind,
  PoolStrategy,
  SequentialItemInput,
} from '@tap/shared'
import { and, count, eq, inArray, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import {
  contentPools,
  media,
  pages,
  poolAssignments,
  poolItems,
} from '../../db/schema'
import { toMediaUrl } from './comment-resolver'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type PoolOwnerType = 'page' | 'group'
export type PoolItemRow = {
  id: string
  text: string
  usedRound: number
  seq?: number | null
  mediaId?: string | null
  mediaPath?: string | null
}
export type AssignPoolInput = {
  ownerType: PoolOwnerType
  ownerId: string
  kind: PoolKind
  poolId: string | null
  mode?: AssignmentMode | null
  linkPoolId?: string | null
  commentCount?: number | null
  imageMode?: CommentImageMode | null
  imagePoolId?: string | null
  imageCount?: number | null
}
export type AssignBulkInput = {
  ownerType: PoolOwnerType
  ownerIds: string[]
  kind: PoolKind
  poolId: string | null
  mode?: AssignmentMode | null
  linkPoolId?: string | null
  commentCount?: number | null
  imageMode?: CommentImageMode | null
  imagePoolId?: string | null
  imageCount?: number | null
}
export type EffectiveContentConfig = {
  mode: ContentMode | null
  pool: PoolDto | null
  linkPool: PoolDto | null
}
export type EffectiveCommentConfig = {
  mode: CommentMode | null
  pool: PoolDto | null
  commentCount: number | null
  imageMode: CommentImageMode | null
  imagePool: PoolDto | null
  imageCount: number | null
  linkedLinkPool: PoolDto | null
}

type DbClient = ReturnType<typeof createDb>['db']
type DbExecutor = Pick<DbClient, 'select' | 'insert' | 'update' | 'delete'>

function uniqueMediaIds(rows: { mediaId: string | null }[]): string[] {
  return [
    ...new Set(
      rows.map((r) => r.mediaId).filter((id): id is string => id !== null),
    ),
  ]
}

function parseAssignArgs(
  ownerTypeOrInput: PoolOwnerType | AssignPoolInput,
  ownerId?: string,
  kind?: PoolKind,
  poolId?: string | null,
  mode?: AssignmentMode | null,
  linkPoolId?: string | null,
): AssignPoolInput {
  if (typeof ownerTypeOrInput === 'object') return ownerTypeOrInput
  return {
    ownerType: ownerTypeOrInput,
    ownerId: ownerId as string,
    kind: kind as PoolKind,
    poolId: poolId ?? null,
    mode,
    linkPoolId,
  }
}

export type PoolsRepository = {
  list(): Promise<PoolDto[]>
  get(id: string): Promise<PoolDto | null>
  create(kind: PoolKind, name: string, strategy?: PoolStrategy): Promise<string>
  rename(id: string, name: string): Promise<void>
  update(
    id: string,
    patch: {
      name?: string
      strategy?: PoolStrategy
      linkedLinkPoolId?: string | null
    },
  ): Promise<void>
  remove(id: string): Promise<string[]>
  listItems(poolId: string): Promise<PoolItemDto[]>
  getPoolItems(poolId: string): Promise<PoolItemRow[]>
  getItemBySeq(poolId: string, seq: number): Promise<PoolItemRow | null>
  addItems(poolId: string, texts: string[]): Promise<number>
  replaceItems(poolId: string, texts: string[]): Promise<number>
  insertImageItems?(
    poolId: string,
    items: Array<{ mediaId: string; text: string; seq: number | null }>,
  ): Promise<number>
  checkMedia?(
    ids: string[],
  ): Promise<
    Array<{ id: string; kind: 'image' | 'video'; deletedAt: Date | null }>
  >
  importSequential(
    poolId: string,
    items: SequentialItemInput[],
    mode: 'append' | 'replace' | 'insert',
  ): Promise<{ added: number; updated: number; total: number }>
  clearItems(poolId: string): Promise<string[]>
  removeItem(poolId: string, itemId: string): Promise<string[]>
  /** poolId = null && mode = null ⇒ bỏ gán (xoá dòng gán). */
  assign(input: AssignPoolInput): Promise<void>
  assign(
    ownerType: PoolOwnerType,
    ownerId: string,
    kind: PoolKind,
    poolId: string | null,
    mode?: AssignmentMode | null,
    linkPoolId?: string | null,
  ): Promise<void>
  assignBulk(input: AssignBulkInput): Promise<void>
  /** Mọi dòng gán kho (trang và nhóm). */
  listAssignments(): Promise<PoolAssignmentDto[]>
  /** Cấu hình lấy nội dung hiệu lực của trang (trang → nhóm). */
  getEffectiveContentConfig(pageId: string): Promise<EffectiveContentConfig>
  /** Cấu hình bình luận hiệu lực của trang (trang → nhóm). */
  getEffectiveCommentConfig?(pageId: string): Promise<EffectiveCommentConfig>
  /** Các mục của kho hiệu lực (trang, rồi nhóm). Không có kho ⇒ mảng rỗng. */
  getEffectiveItems(pageId: string, kind: PoolKind): Promise<PoolItemRow[]>
  /** Kho hiệu lực của trang theo loại (trang, rồi nhóm). Không có ⇒ null. */
  getEffectivePool(pageId: string, kind: PoolKind): Promise<PoolDto | null>
  /** used_round += 1 cho các mục (id đã xoá thì bỏ qua). */
  incrementUsed(itemIds: string[]): Promise<void>
  /** Tăng used_round có điều kiện (chống bốc trùng khi chạy song song). true nếu trúng dòng. */
  markUsed(itemId: string, oldRound: number, newRound: number): Promise<boolean>
}

export function createPoolsRepository(db: DbClient): PoolsRepository {
  async function load(id?: string): Promise<PoolDto[]> {
    if (id !== undefined && !UUID_RE.test(id)) return []
    const rows = await db
      .select({
        id: contentPools.id,
        kind: contentPools.kind,
        name: contentPools.name,
        strategy: contentPools.strategy,
        linkedLinkPoolId: contentPools.linkedLinkPoolId,
        itemCount: count(poolItems.id),
      })
      .from(contentPools)
      .leftJoin(poolItems, eq(poolItems.poolId, contentPools.id))
      .where(id ? eq(contentPools.id, id) : undefined)
      .groupBy(contentPools.id)
      .orderBy(contentPools.createdAt)
    return rows.map((r) => ({ ...r, itemCount: Number(r.itemCount) }))
  }

  async function findAssignment(
    ownerType: PoolOwnerType,
    ownerId: string,
    kind: PoolKind,
  ) {
    const rows = await db
      .select({
        poolId: poolAssignments.poolId,
        mode: poolAssignments.mode,
        linkPoolId: poolAssignments.linkPoolId,
        commentCount: poolAssignments.commentCount,
        imageMode: poolAssignments.imageMode,
        imagePoolId: poolAssignments.imagePoolId,
        imageCount: poolAssignments.imageCount,
      })
      .from(poolAssignments)
      .where(
        and(
          eq(poolAssignments.ownerType, ownerType),
          eq(poolAssignments.ownerId, ownerId),
          eq(poolAssignments.kind, kind),
        ),
      )
    return rows[0] ?? null
  }

  /** Dòng gán hiệu lực: ưu tiên trang (kể cả khi poolId = null như filename*); thiếu mới lấy nhóm. */
  async function effectiveAssignment(pageId: string, kind: PoolKind) {
    const page = await db
      .select({ groupId: pages.groupId })
      .from(pages)
      .where(eq(pages.id, pageId))
    if (!page[0]) return null
    const pageRow = await findAssignment('page', pageId, kind)
    if (pageRow) return pageRow
    return page[0].groupId
      ? findAssignment('group', page[0].groupId, kind)
      : null
  }

  /** Id kho hiệu lực: gán theo trang, thiếu thì lấy gán theo nhóm của trang. */
  async function effectivePoolId(
    pageId: string,
    kind: PoolKind,
  ): Promise<string | null> {
    return (await effectiveAssignment(pageId, kind))?.poolId ?? null
  }

  async function applyAssignment(
    executor: DbExecutor,
    input: AssignPoolInput,
  ): Promise<void> {
    const mode = input.mode ?? null
    const linkPoolId = input.linkPoolId ?? null
    const commentCount = input.commentCount ?? null
    const imageMode = input.imageMode ?? null
    const imagePoolId = input.imagePoolId ?? null
    const imageCount = input.imageCount ?? null
    if (input.poolId === null && mode === null && imageMode === null) {
      await executor
        .delete(poolAssignments)
        .where(
          and(
            eq(poolAssignments.ownerType, input.ownerType),
            eq(poolAssignments.ownerId, input.ownerId),
            eq(poolAssignments.kind, input.kind),
          ),
        )
      return
    }
    await executor
      .insert(poolAssignments)
      .values({
        ownerType: input.ownerType,
        ownerId: input.ownerId,
        kind: input.kind,
        poolId: input.poolId,
        mode,
        linkPoolId,
        commentCount,
        imageMode,
        imagePoolId,
        imageCount,
      })
      .onConflictDoUpdate({
        target: [
          poolAssignments.ownerType,
          poolAssignments.ownerId,
          poolAssignments.kind,
        ],
        set: {
          poolId: input.poolId,
          mode,
          linkPoolId,
          commentCount,
          imageMode,
          imagePoolId,
          imageCount,
        },
      })
  }

  async function getPoolItems(poolId: string): Promise<PoolItemRow[]> {
    if (!UUID_RE.test(poolId)) return []
    return db
      .select({
        id: poolItems.id,
        text: poolItems.text,
        usedRound: poolItems.usedRound,
        seq: poolItems.seq,
        mediaId: poolItems.mediaId,
        mediaPath: media.path,
      })
      .from(poolItems)
      .leftJoin(media, eq(media.id, poolItems.mediaId))
      .where(eq(poolItems.poolId, poolId))
  }

  return {
    list: () => load(),
    async get(id) {
      return (await load(id))[0] ?? null
    },
    async create(kind, name, strategy = 'random') {
      const [row] = await db
        .insert(contentPools)
        .values({ kind, name, strategy })
        .returning({ id: contentPools.id })
      if (!row) throw new Error('Không tạo được kho')
      return row.id
    },
    async rename(id, name) {
      await db.update(contentPools).set({ name }).where(eq(contentPools.id, id))
    },
    async update(id, patch) {
      const set: {
        name?: string
        strategy?: PoolStrategy
        linkedLinkPoolId?: string | null
      } = {}
      if (patch.name !== undefined) set.name = patch.name
      if (patch.strategy !== undefined) set.strategy = patch.strategy
      if (patch.linkedLinkPoolId !== undefined)
        set.linkedLinkPoolId = patch.linkedLinkPoolId
      if (Object.keys(set).length === 0) return
      await db.update(contentPools).set(set).where(eq(contentPools.id, id))
    },
    async remove(id) {
      if (!UUID_RE.test(id)) return []
      return db.transaction(async (tx) => {
        const rows = await tx
          .delete(poolItems)
          .where(eq(poolItems.poolId, id))
          .returning({ mediaId: poolItems.mediaId })
        await tx.delete(contentPools).where(eq(contentPools.id, id))
        return uniqueMediaIds(rows)
      })
    },
    async listItems(poolId) {
      if (!UUID_RE.test(poolId)) return []
      const rows = await db
        .select({
          id: poolItems.id,
          text: poolItems.text,
          seq: poolItems.seq,
          mediaId: poolItems.mediaId,
        })
        .from(poolItems)
        .where(eq(poolItems.poolId, poolId))
        .orderBy(
          sql`${poolItems.seq} asc nulls last`,
          poolItems.createdAt,
          poolItems.id,
        )
      return rows.map((r) => ({
        ...r,
        mediaUrl: toMediaUrl(r.mediaId),
      }))
    },
    getPoolItems,
    async getItemBySeq(poolId, seq) {
      if (!UUID_RE.test(poolId) || !Number.isSafeInteger(seq) || seq < 1) {
        return null
      }
      const rows = await db
        .select({
          id: poolItems.id,
          text: poolItems.text,
          usedRound: poolItems.usedRound,
          seq: poolItems.seq,
          mediaId: poolItems.mediaId,
          mediaPath: media.path,
        })
        .from(poolItems)
        .leftJoin(media, eq(media.id, poolItems.mediaId))
        .where(and(eq(poolItems.poolId, poolId), eq(poolItems.seq, seq)))
      return rows[0] ?? null
    },
    async addItems(poolId, texts) {
      if (texts.length === 0) return 0
      await db.insert(poolItems).values(texts.map((text) => ({ poolId, text })))
      return texts.length
    },
    async replaceItems(poolId, texts) {
      await db.transaction(async (tx) => {
        await tx.delete(poolItems).where(eq(poolItems.poolId, poolId))
        if (texts.length > 0) {
          await tx
            .insert(poolItems)
            .values(texts.map((text) => ({ poolId, text, seq: null })))
        }
      })
      return texts.length
    },
    async insertImageItems(poolId, items) {
      if (items.length === 0) return 0
      await db.insert(poolItems).values(
        items.map((item) => ({
          poolId,
          text: item.text,
          mediaId: item.mediaId,
          seq: item.seq,
        })),
      )
      return items.length
    },
    async checkMedia(ids) {
      const validIds = [...new Set(ids)].filter((id) => UUID_RE.test(id))
      if (validIds.length === 0) return []
      return db
        .select({
          id: media.id,
          kind: media.kind,
          deletedAt: media.deletedAt,
        })
        .from(media)
        .where(inArray(media.id, validIds))
    },
    async importSequential(poolId, items, mode) {
      return db.transaction(async (tx) => {
        const values = items.map((i) => ({ poolId, text: i.text, seq: i.seq }))
        if (mode === 'replace') {
          await tx.delete(poolItems).where(eq(poolItems.poolId, poolId))
          if (values.length > 0) await tx.insert(poolItems).values(values)
          return { added: items.length, updated: 0, total: items.length }
        }

        let added = 0
        let updated = 0
        if (mode === 'insert' && values.length > 0) {
          await tx.insert(poolItems).values(values)
          added = values.length
        } else if (items.length > 0) {
          const seqs = items.map((i) => i.seq)
          const existing = await tx
            .select({ seq: poolItems.seq })
            .from(poolItems)
            .where(
              and(eq(poolItems.poolId, poolId), inArray(poolItems.seq, seqs)),
            )
          const existingSet = new Set(existing.map((r) => r.seq))
          updated = items.filter((i) => existingSet.has(i.seq)).length
          added = items.length - updated
          await tx
            .insert(poolItems)
            .values(values)
            .onConflictDoUpdate({
              target: [poolItems.poolId, poolItems.seq],
              targetWhere: sql`${poolItems.seq} is not null`,
              set: { text: sql`excluded.text` },
            })
        }

        const [countRow] = await tx
          .select({ total: count() })
          .from(poolItems)
          .where(eq(poolItems.poolId, poolId))
        return { added, updated, total: Number(countRow?.total ?? 0) }
      })
    },
    async clearItems(poolId) {
      if (!UUID_RE.test(poolId)) return []
      const rows = await db
        .delete(poolItems)
        .where(eq(poolItems.poolId, poolId))
        .returning({ mediaId: poolItems.mediaId })
      return uniqueMediaIds(rows)
    },
    async removeItem(poolId, itemId) {
      if (!UUID_RE.test(poolId) || !UUID_RE.test(itemId)) return []
      const rows = await db
        .delete(poolItems)
        .where(and(eq(poolItems.poolId, poolId), eq(poolItems.id, itemId)))
        .returning({ mediaId: poolItems.mediaId })
      return uniqueMediaIds(rows)
    },
    async listAssignments() {
      const rows = await db
        .select({
          ownerType: poolAssignments.ownerType,
          ownerId: poolAssignments.ownerId,
          kind: poolAssignments.kind,
          poolId: poolAssignments.poolId,
          mode: poolAssignments.mode,
          linkPoolId: poolAssignments.linkPoolId,
          commentCount: poolAssignments.commentCount,
          imageMode: poolAssignments.imageMode,
          imagePoolId: poolAssignments.imagePoolId,
          imageCount: poolAssignments.imageCount,
        })
        .from(poolAssignments)
        .orderBy(
          poolAssignments.ownerType,
          poolAssignments.ownerId,
          poolAssignments.kind,
        )
      return rows.map((r) => ({
        ownerType: r.ownerType,
        ownerId: r.ownerId,
        kind: r.kind,
        poolId: r.poolId,
        ...(r.mode !== null ? { mode: r.mode } : {}),
        ...(r.linkPoolId !== null ? { linkPoolId: r.linkPoolId } : {}),
        ...(r.kind === 'comment' && r.mode === 'random'
          ? { commentCount: r.commentCount }
          : r.commentCount !== null
            ? { commentCount: r.commentCount }
            : {}),
        ...(r.imageMode !== null ? { imageMode: r.imageMode } : {}),
        ...(r.imagePoolId !== null ? { imagePoolId: r.imagePoolId } : {}),
        ...(r.imageCount !== null ? { imageCount: r.imageCount } : {}),
      }))
    },
    async assign(
      ownerTypeOrInput: PoolOwnerType | AssignPoolInput,
      ownerId?: string,
      kind?: PoolKind,
      poolId?: string | null,
      mode?: AssignmentMode | null,
      linkPoolId?: string | null,
    ) {
      await applyAssignment(
        db,
        parseAssignArgs(
          ownerTypeOrInput,
          ownerId,
          kind,
          poolId,
          mode,
          linkPoolId,
        ),
      )
    },
    async assignBulk(input) {
      const uniqueIds = [...new Set(input.ownerIds)]
      if (uniqueIds.length === 0) return
      await db.transaction(async (tx) => {
        for (const ownerId of uniqueIds) {
          await applyAssignment(tx, {
            ownerType: input.ownerType,
            ownerId,
            kind: input.kind,
            poolId: input.poolId,
            mode: input.mode,
            linkPoolId: input.linkPoolId,
            commentCount: input.commentCount,
            imageMode: input.imageMode,
            imagePoolId: input.imagePoolId,
            imageCount: input.imageCount,
          })
        }
      })
    },
    async getEffectiveContentConfig(pageId) {
      const row = await effectiveAssignment(pageId, 'caption')
      if (!row) return { mode: null, pool: null, linkPool: null }
      const pool = row.poolId ? ((await load(row.poolId))[0] ?? null) : null
      const linkPoolId = row.linkPoolId ?? pool?.linkedLinkPoolId ?? null
      const linkPool = linkPoolId ? ((await load(linkPoolId))[0] ?? null) : null
      const rowMode: ContentMode | null =
        row.mode && row.mode !== 'none' ? row.mode : null
      const mode: ContentMode | null =
        rowMode ?? (pool ? (pool.strategy ?? 'random') : null)
      return { mode, pool, linkPool }
    },
    async getEffectiveCommentConfig(pageId) {
      const row = await effectiveAssignment(pageId, 'comment')
      if (!row) {
        return {
          mode: null,
          pool: null,
          commentCount: null,
          imageMode: null,
          imagePool: null,
          imageCount: null,
          linkedLinkPool: null,
        }
      }
      const pool = row.poolId ? ((await load(row.poolId))[0] ?? null) : null
      const imagePool = row.imagePoolId
        ? ((await load(row.imagePoolId))[0] ?? null)
        : null
      const linkedLinkPool = pool?.linkedLinkPoolId
        ? ((await load(pool.linkedLinkPoolId))[0] ?? null)
        : null
      const rowMode: CommentMode | null =
        row.mode &&
        row.mode !== 'filename_link' &&
        row.mode !== 'filename_link_inline'
          ? row.mode
          : null
      const mode: CommentMode | null =
        row.imageMode === 'folder_named' || row.imageMode === 'folder_silent'
          ? null
          : (rowMode ??
            (pool
              ? pool.strategy === 'sequential'
                ? 'sequential'
                : 'random'
              : null))
      return {
        mode,
        pool,
        commentCount:
          row.commentCount ??
          (row.mode === null && mode === 'random' ? 1 : null),
        imageMode: row.imageMode ?? null,
        imagePool,
        imageCount: row.imageCount ?? null,
        linkedLinkPool,
      }
    },
    async getEffectivePool(pageId, kind) {
      const poolId = await effectivePoolId(pageId, kind)
      return poolId ? ((await load(poolId))[0] ?? null) : null
    },
    async getEffectiveItems(pageId, kind) {
      const poolId = await effectivePoolId(pageId, kind)
      if (!poolId) return []
      return getPoolItems(poolId)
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
