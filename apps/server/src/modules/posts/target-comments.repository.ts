import type { CommentStatus } from '@tap/shared'
import { and, asc, eq, inArray, max } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { media, postTargetComments } from '../../db/schema'

type DbClient = ReturnType<typeof createDb>['db']

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type TargetCommentRow = {
  id: string
  targetId: string
  orderIndex: number
  text: string
  mediaId: string | null
  mediaPath: string | null
  status: CommentStatus
  fbCommentId: string | null
  postedAt: Date | null
  errorCode: string | null
  errorMessage: string | null
  createdAt: Date
  updatedAt: Date
}

export type NewTargetComment = {
  targetId: string
  orderIndex: number
  text: string
  mediaId?: string | null
  status?: CommentStatus
  fbCommentId?: string | null
  postedAt?: Date | null
  errorCode?: string | null
  errorMessage?: string | null
}

export type ReplaceTargetCommentInput = {
  text: string
  mediaId?: string | null
  status?: CommentStatus
  orderIndex?: number
}

export type TargetCommentPatch = Partial<{
  text: string
  mediaId: string | null
  status: CommentStatus
  fbCommentId: string | null
  postedAt: Date | null
  errorCode: string | null
  errorMessage: string | null
}>

export type TargetCommentsRepository = {
  listForTarget(targetId: string): Promise<TargetCommentRow[]>
  listForTargets(
    targetIds: string[],
  ): Promise<Record<string, TargetCommentRow[]>>
  insertMany(rows: NewTargetComment[]): Promise<TargetCommentRow[]>
  replacePending(
    targetId: string,
    rows: ReplaceTargetCommentInput[],
  ): Promise<TargetCommentRow[]>
  cancelPending(targetId: string): Promise<number>
  hasPendingOrFailed(targetId: string): Promise<boolean>
  claimAndMark(
    commentId: string,
    expectedStatuses: CommentStatus[],
    patch: TargetCommentPatch,
  ): Promise<boolean>
  /** Trả về orderIndex lớn nhất hiện có của target, hoặc -1 nếu chưa có comment nào. */
  maxOrderIndex(targetId: string): Promise<number>
}

const selectColumns = {
  id: postTargetComments.id,
  targetId: postTargetComments.targetId,
  orderIndex: postTargetComments.orderIndex,
  text: postTargetComments.text,
  mediaId: postTargetComments.mediaId,
  mediaPath: media.path,
  mediaDeletedAt: media.deletedAt,
  status: postTargetComments.status,
  fbCommentId: postTargetComments.fbCommentId,
  postedAt: postTargetComments.postedAt,
  errorCode: postTargetComments.errorCode,
  errorMessage: postTargetComments.errorMessage,
  createdAt: postTargetComments.createdAt,
  updatedAt: postTargetComments.updatedAt,
}

function mapRow(r: {
  id: string
  targetId: string
  orderIndex: number
  text: string
  mediaId: string | null
  mediaPath: string | null
  mediaDeletedAt: Date | null
  status: CommentStatus
  fbCommentId: string | null
  postedAt: Date | null
  errorCode: string | null
  errorMessage: string | null
  createdAt: Date
  updatedAt: Date
}): TargetCommentRow {
  return {
    id: r.id,
    targetId: r.targetId,
    orderIndex: r.orderIndex,
    text: r.text,
    mediaId: r.mediaId,
    mediaPath: r.mediaDeletedAt ? null : (r.mediaPath ?? null),
    status: r.status,
    fbCommentId: r.fbCommentId,
    postedAt: r.postedAt,
    errorCode: r.errorCode,
    errorMessage: r.errorMessage,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }
}

async function attachMediaPaths(
  db: Pick<DbClient, 'select'>,
  inserted: (typeof postTargetComments.$inferSelect)[],
): Promise<TargetCommentRow[]> {
  const mediaIds = [
    ...new Set(
      inserted
        .map((r) => r.mediaId)
        .filter((id): id is string => id !== null && UUID.test(id)),
    ),
  ]
  const pathById = new Map<string, string | null>()
  if (mediaIds.length > 0) {
    const mediaRows = await db
      .select({ id: media.id, path: media.path, deletedAt: media.deletedAt })
      .from(media)
      .where(inArray(media.id, mediaIds))
    for (const m of mediaRows) {
      pathById.set(m.id, m.deletedAt ? null : (m.path ?? null))
    }
  }
  return inserted.map((r) => ({
    ...r,
    mediaPath: r.mediaId ? (pathById.get(r.mediaId) ?? null) : null,
  }))
}

export function createTargetCommentsRepository(
  db: DbClient,
): TargetCommentsRepository {
  return {
    async listForTarget(targetId) {
      if (!UUID.test(targetId)) return []
      const rows = await db
        .select(selectColumns)
        .from(postTargetComments)
        .leftJoin(media, eq(media.id, postTargetComments.mediaId))
        .where(eq(postTargetComments.targetId, targetId))
        .orderBy(
          asc(postTargetComments.orderIndex),
          asc(postTargetComments.createdAt),
        )
      return rows.map(mapRow)
    },

    async listForTargets(targetIds) {
      const out: Record<string, TargetCommentRow[]> = {}
      const validIds = [...new Set(targetIds)].filter((id) => UUID.test(id))
      if (validIds.length === 0) return out
      const rows = await db
        .select(selectColumns)
        .from(postTargetComments)
        .leftJoin(media, eq(media.id, postTargetComments.mediaId))
        .where(inArray(postTargetComments.targetId, validIds))
        .orderBy(
          asc(postTargetComments.orderIndex),
          asc(postTargetComments.createdAt),
        )
      for (const r of rows) {
        const mapped = mapRow(r)
        const list = out[mapped.targetId] ?? []
        list.push(mapped)
        out[mapped.targetId] = list
      }
      return out
    },

    async insertMany(rows) {
      if (rows.length === 0) return []
      const inserted = await db
        .insert(postTargetComments)
        .values(
          rows.map((r) => ({
            targetId: r.targetId,
            orderIndex: r.orderIndex,
            text: r.text,
            mediaId: r.mediaId ?? null,
            status: r.status ?? ('pending' as const),
            fbCommentId: r.fbCommentId ?? null,
            postedAt: r.postedAt ?? null,
            errorCode: r.errorCode ?? null,
            errorMessage: r.errorMessage ?? null,
          })),
        )
        .returning()
      return attachMediaPaths(db, inserted)
    },

    async replacePending(targetId, rows) {
      if (!UUID.test(targetId)) return []
      return db.transaction(async (tx) => {
        await tx
          .delete(postTargetComments)
          .where(
            and(
              eq(postTargetComments.targetId, targetId),
              inArray(postTargetComments.status, ['pending', 'failed']),
            ),
          )
        if (rows.length === 0) return []
        const [maxRow] = await tx
          .select({ max: max(postTargetComments.orderIndex) })
          .from(postTargetComments)
          .where(eq(postTargetComments.targetId, targetId))
        const startOrder = (maxRow?.max ?? -1) + 1
        const inserted = await tx
          .insert(postTargetComments)
          .values(
            rows.map((r, i) => ({
              targetId,
              orderIndex: r.orderIndex ?? startOrder + i,
              text: r.text,
              mediaId: r.mediaId ?? null,
              status: r.status ?? ('pending' as const),
            })),
          )
          .returning()
        return attachMediaPaths(tx, inserted)
      })
    },

    async cancelPending(targetId) {
      if (!UUID.test(targetId)) return 0
      const rows = await db
        .update(postTargetComments)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(
          and(
            eq(postTargetComments.targetId, targetId),
            inArray(postTargetComments.status, ['pending', 'failed']),
          ),
        )
        .returning({ id: postTargetComments.id })
      return rows.length
    },

    async hasPendingOrFailed(targetId) {
      if (!UUID.test(targetId)) return false
      const rows = await db
        .select({ id: postTargetComments.id })
        .from(postTargetComments)
        .where(
          and(
            eq(postTargetComments.targetId, targetId),
            inArray(postTargetComments.status, ['pending', 'failed']),
          ),
        )
        .limit(1)
      return rows.length > 0
    },

    async claimAndMark(commentId, expectedStatuses, patch) {
      if (!UUID.test(commentId) || expectedStatuses.length === 0) return false
      const rows = await db
        .update(postTargetComments)
        .set({ ...patch, updatedAt: new Date() })
        .where(
          and(
            eq(postTargetComments.id, commentId),
            inArray(postTargetComments.status, expectedStatuses),
          ),
        )
        .returning({ id: postTargetComments.id })
      return rows.length > 0
    },

    async maxOrderIndex(targetId) {
      if (!UUID.test(targetId)) return -1
      const rows = await db
        .select({ max: max(postTargetComments.orderIndex) })
        .from(postTargetComments)
        .where(eq(postTargetComments.targetId, targetId))
      return rows[0]?.max ?? -1
    },
  }
}
