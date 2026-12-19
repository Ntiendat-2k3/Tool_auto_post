import type { PostKind, TargetCommentDto, TargetStatus } from '@tap/shared'
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import {
  fbAccounts,
  pages,
  posts,
  postTargetComments,
  postTargets,
} from '../../db/schema'
import { toMediaUrl } from '../pools/comment-resolver'
import {
  createTargetCommentsRepository,
  type TargetCommentRow,
  type TargetCommentsRepository,
} from './target-comments.repository'

type DbClient = ReturnType<typeof createDb>['db']

export type TargetRow = {
  id: string
  postId: string
  pageId: string
  pageName: string
  kind: PostKind
  scheduledAt: Date
  originalScheduledAt: Date
  status: TargetStatus
  attempts: number
  renderedContent: string | null
  renderedComment: string | null
  comments?: TargetCommentDto[]
  fbPostId: string | null
  permalink: string | null
  errorCode: string | null
  errorMessage: string | null
  commentWarning: string | null
  publishedAt: Date | null
  /** Ghi chú hệ thống, vd `fb_schedule_unsupported`. */
  note: string | null
  publishedByName?: string | null
}

export type TargetPatch = Partial<{
  status: TargetStatus
  attempts: number
  scheduledAt: Date
  originalScheduledAt: Date
  renderedContent: string
  renderedComment: string | null
  errorCode: string | null
  errorMessage: string | null
  fbPostId: string | null
  permalink: string | null
  fbScheduledAt: Date | null
  commentDueAt: Date | null
  note: string | null
}>

export type TargetsRepository = {
  removeFromQueue(ids: string[]): Promise<string[]>
  list(filter: {
    targetId?: string
    pageId?: string
    status?: TargetStatus
    /** Mặc định 500 (danh sách); xuất CSV truyền mức trần lớn hơn. */
    limit?: number
  }): Promise<TargetRow[]>
  get(id: string): Promise<TargetRow | null>
  getMany?(ids: string[]): Promise<TargetRow[]>
  lockTargetsForUpdate?(ids: string[]): Promise<TargetRow[]>
  /** UPDATE ... WHERE id AND status IN (...). false nếu không dòng nào đổi. */
  updateIf(
    id: string,
    statuses: TargetStatus[],
    patch: TargetPatch,
  ): Promise<boolean>
  upcoming(from: Date, to: Date): Promise<TargetRow[]>
  recentPublished(limit: number): Promise<TargetRow[]>
  failedCount(): Promise<number>
  withTransaction?<T>(
    fn: (repos: {
      targets: TargetsRepository
      targetComments?: TargetCommentsRepository
    }) => Promise<T>,
  ): Promise<T>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const columns = {
  id: postTargets.id,
  postId: postTargets.postId,
  pageId: postTargets.pageId,
  pageName: pages.name,
  kind: posts.kind,
  scheduledAt: postTargets.scheduledAt,
  originalScheduledAt: postTargets.originalScheduledAt,
  status: postTargets.status,
  attempts: postTargets.attempts,
  renderedContent: postTargets.renderedContent,
  renderedComment: postTargets.renderedComment,
  fbPostId: postTargets.fbPostId,
  permalink: postTargets.permalink,
  errorCode: postTargets.errorCode,
  errorMessage: postTargets.errorMessage,
  commentWarning: postTargets.commentWarning,
  publishedAt: postTargets.publishedAt,
  note: postTargets.note,
  publishedByName: fbAccounts.name,
}

function toCommentDto(row: TargetCommentRow): TargetCommentDto {
  return {
    id: row.id,
    targetId: row.targetId,
    orderIndex: row.orderIndex,
    text: row.text,
    mediaId: row.mediaId,
    mediaUrl: toMediaUrl(row.mediaId),
    status: row.status,
    fbCommentId: row.fbCommentId,
    postedAt: row.postedAt?.toISOString() ?? null,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
  }
}

export function createTargetsRepository(
  db: DbClient,
  deps?: {
    targetComments?: Pick<TargetCommentsRepository, 'listForTargets'>
  },
): TargetsRepository {
  const targetComments = deps?.targetComments
  const inQueue = isNull(postTargets.removedFromQueueAt)

  const base = () =>
    db
      .select(columns)
      .from(postTargets)
      .innerJoin(pages, eq(pages.id, postTargets.pageId))
      .innerJoin(posts, eq(posts.id, postTargets.postId))
      .leftJoin(fbAccounts, eq(fbAccounts.id, postTargets.publishedByAccountId))

  async function attachComments(rows: TargetRow[]): Promise<TargetRow[]> {
    if (!targetComments || rows.length === 0) return rows
    const byTarget = await targetComments.listForTargets(rows.map((r) => r.id))
    return rows.map((r) => ({
      ...r,
      comments: (byTarget[r.id] ?? []).map(toCommentDto),
    }))
  }

  return {
    async removeFromQueue(ids) {
      if (!ids.length) return []
      return db.transaction(async (tx) => {
        const now = new Date()
        // Cùng một UPDATE kiểm tra trạng thái và hủy lịch để tránh tranh chấp
        // với worker đang chuyển queued sang publishing.
        const removed = await tx
          .update(postTargets)
          .set({
            removedFromQueueAt: now,
            updatedAt: now,
            status: sql`case when ${postTargets.status} = 'published' then 'published' else 'cancelled' end`,
          })
          .where(
            and(
              inQueue,
              inArray(postTargets.id, ids),
              inArray(postTargets.status, [
                'draft',
                'queued',
                'failed',
                'missed',
                'cancelled',
                'published',
              ]),
            ),
          )
          .returning({ id: postTargets.id, status: postTargets.status })
        const cancelled = removed
          .filter((r) => r.status === 'cancelled')
          .map((r) => r.id)
        if (cancelled.length) {
          await tx
            .update(postTargetComments)
            .set({ status: 'cancelled', updatedAt: now })
            .where(
              and(
                inArray(postTargetComments.targetId, cancelled),
                inArray(postTargetComments.status, ['pending', 'failed']),
              ),
            )
        }
        return removed.map((r) => r.id)
      })
    },
    async list({ targetId, pageId, status, limit = 500 }) {
      const conds = [
        inQueue,
        targetId ? eq(postTargets.id, targetId) : undefined,
        pageId ? eq(postTargets.pageId, pageId) : undefined,
        status ? eq(postTargets.status, status) : undefined,
      ]
      const rows = await base()
        .where(and(...conds))
        .orderBy(desc(postTargets.scheduledAt))
        .limit(limit)
      return attachComments(rows)
    },
    async get(id) {
      if (!UUID.test(id)) return null
      const rows = await base().where(and(inQueue, eq(postTargets.id, id)))
      const withComments = await attachComments(rows)
      return withComments[0] ?? null
    },
    async getMany(ids) {
      const validIds = [...new Set(ids)].filter((id) => UUID.test(id))
      if (validIds.length === 0) return []
      const rows = await base().where(
        and(inQueue, inArray(postTargets.id, validIds)),
      )
      return attachComments(rows)
    },
    async lockTargetsForUpdate(ids) {
      const validIds = [...new Set(ids)].filter((id) => UUID.test(id))
      if (validIds.length === 0) return []
      const rows = await base()
        .where(and(inQueue, inArray(postTargets.id, validIds)))
        .orderBy(asc(postTargets.id))
        .for('update', { of: postTargets })
      return attachComments(rows)
    },
    async updateIf(id, statuses, patch) {
      if (!UUID.test(id)) return false
      const rows = await db
        .update(postTargets)
        .set({ ...patch, updatedAt: new Date() })
        .where(
          and(
            inQueue,
            eq(postTargets.id, id),
            inArray(postTargets.status, statuses),
          ),
        )
        .returning({ id: postTargets.id })
      return rows.length > 0
    },
    async upcoming(from, to) {
      const rows = await base()
        .where(
          and(
            // Cả bài Tool sẽ đăng lẫn bài đã hẹn trên Facebook.
            inArray(postTargets.status, ['queued', 'scheduled_on_fb']),
            gte(postTargets.scheduledAt, from),
            lte(postTargets.scheduledAt, to),
          ),
        )
        .orderBy(asc(postTargets.scheduledAt))
      return attachComments(rows)
    },
    async recentPublished(limit) {
      const rows = await base()
        .where(eq(postTargets.status, 'published'))
        .orderBy(desc(postTargets.publishedAt))
        .limit(limit)
      return attachComments(rows)
    },
    async failedCount() {
      return db.$count(postTargets, eq(postTargets.status, 'failed'))
    },
    async withTransaction<T>(
      fn: (repos: {
        targets: TargetsRepository
        targetComments?: TargetCommentsRepository
      }) => Promise<T>,
    ): Promise<T> {
      return db.transaction(async (tx) => {
        const txClient = tx as unknown as DbClient
        const txTargetComments = createTargetCommentsRepository(txClient)
        const txTargets = createTargetsRepository(txClient, {
          targetComments: txTargetComments,
        })
        return fn({ targets: txTargets, targetComments: txTargetComments })
      })
    },
  }
}
