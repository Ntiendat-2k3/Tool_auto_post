import type { PostKind, TargetStatus } from '@tap/shared'
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  lt,
  lte,
  max,
  ne,
  notInArray,
} from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { media, pages, posts, postTargets } from '../../db/schema'

export type PublishTarget = {
  id: string
  postId: string
  pageId: string
  kind: PostKind
  linkUrl: string | null
  scheduledAt: Date
  originalScheduledAt: Date
  status: TargetStatus
  attempts: number
  renderedContent: string | null
  renderedComment: string | null
  note: string | null
  fbPostId: string | null
  commentDueAt: Date | null
}

export type PublishPatch = Partial<{
  status: TargetStatus
  attempts: number
  scheduledAt: Date
  publishingStartedAt: Date | null
  fbPostId: string | null
  permalink: string | null
  fbScheduledAt: Date | null
  commentDueAt: Date | null
  publishedAt: Date
  errorCode: string | null
  errorMessage: string | null
  commentWarning: string | null
  note: string | null
  publishedByAccountId: string | null
}>

export type PageScheduleRow = {
  id: string
  status: TargetStatus
  scheduledAt: Date
  originalScheduledAt: Date
  note: string | null
}

/** Truy vấn dành cho worker đăng bài. */
export type PublishRepository = {
  getTarget(id: string): Promise<PublishTarget | null>
  /** Media của bài, theo `order`; path tương đối so với MEDIA_DIR. */
  mediaOf(postId: string): Promise<{ path: string; mime: string }[]>
  lastPublishedAt(pageId: string): Promise<Date | null>
  /** Lần đăng gần nhất của mọi trang khác `pageId`. */
  lastPublishedElsewhere(pageId: string): Promise<Date | null>
  /**
   * Target `queued` và `scheduled_on_fb` của trang: dùng tính khung trống và mốc
   * nối tiếp khi dời bài quá hạn (bài đã hẹn trên Facebook vẫn chiếm khung).
   */
  scheduleRowsOfPage(pageId: string): Promise<PageScheduleRow[]>
  /** UPDATE ... WHERE id AND status IN (...). false nếu không dòng nào đổi. */
  update(
    id: string,
    statuses: TargetStatus[],
    patch: PublishPatch,
    /** Thêm điều kiện scheduled_at <= giá trị này (dùng khi chiếm target). */
    opts?: { scheduledAtLte?: Date },
  ): Promise<boolean>
  /** Các target publishing có publishing_started_at < before ⇒ failed (trừ `exclude`). */
  failStuck(
    before: Date,
    message: string,
    exclude?: readonly string[],
  ): Promise<{ id: string; pageId: string }[]>
  /** Target queued có scheduled_at <= until, theo original_scheduled_at rồi scheduled_at. */
  dueQueued(until: Date): Promise<{ id: string; scheduledAt: Date }[]>
  /** Target queued của trang chế độ `facebook` có scheduled_at trong (from, to]. */
  queuedForFbPush(from: Date, to: Date): Promise<{ id: string }[]>
  /** Target `scheduled_on_fb` có scheduled_at < before (chưa xác nhận đã lên). */
  staleScheduledOnFb(before: Date): Promise<{ id: string }[]>
}

/** Mã lỗi: không rõ bài đã lên trang hay chưa (kẹt hoặc lỗi mạng/server ở bước cuối). */
export const UNKNOWN_OUTCOME_CODE = 'unknown_outcome'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createPublishRepository(
  db: ReturnType<typeof createDb>['db'],
): PublishRepository {
  return {
    async getTarget(id) {
      if (!UUID.test(id)) return null
      const rows = await db
        .select({
          id: postTargets.id,
          postId: postTargets.postId,
          pageId: postTargets.pageId,
          kind: posts.kind,
          linkUrl: posts.linkUrl,
          scheduledAt: postTargets.scheduledAt,
          originalScheduledAt: postTargets.originalScheduledAt,
          status: postTargets.status,
          attempts: postTargets.attempts,
          renderedContent: postTargets.renderedContent,
          renderedComment: postTargets.renderedComment,
          note: postTargets.note,
          fbPostId: postTargets.fbPostId,
          commentDueAt: postTargets.commentDueAt,
        })
        .from(postTargets)
        .innerJoin(posts, eq(posts.id, postTargets.postId))
        .where(eq(postTargets.id, id))
      return rows[0] ?? null
    },
    async mediaOf(postId) {
      const rows = await db
        .select({ path: media.path, mime: media.mime })
        .from(media)
        .where(eq(media.postId, postId))
        .orderBy(asc(media.order))
      // File đã dọn không thể đăng; không được lặng lẽ đăng thiếu media.
      return rows.map((r) => {
        if (!r.path) throw new Error('File media đã được dọn, không đăng được')
        return { path: r.path, mime: r.mime }
      })
    },
    async lastPublishedAt(pageId) {
      const rows = await db
        .select({ at: max(postTargets.publishedAt) })
        .from(postTargets)
        .where(
          and(
            eq(postTargets.pageId, pageId),
            eq(postTargets.status, 'published'),
            isNotNull(postTargets.publishedAt),
          ),
        )
      return rows[0]?.at ?? null
    },
    async lastPublishedElsewhere(pageId) {
      const rows = await db
        .select({ at: max(postTargets.publishedAt) })
        .from(postTargets)
        .where(
          and(
            ne(postTargets.pageId, pageId),
            eq(postTargets.status, 'published'),
            isNotNull(postTargets.publishedAt),
          ),
        )
      return rows[0]?.at ?? null
    },
    async scheduleRowsOfPage(pageId) {
      return db
        .select({
          id: postTargets.id,
          status: postTargets.status,
          scheduledAt: postTargets.scheduledAt,
          originalScheduledAt: postTargets.originalScheduledAt,
          note: postTargets.note,
        })
        .from(postTargets)
        .where(
          and(
            eq(postTargets.pageId, pageId),
            inArray(postTargets.status, ['queued', 'scheduled_on_fb']),
          ),
        )
    },
    async update(id, statuses, patch, opts) {
      if (!UUID.test(id)) return false
      const rows = await db
        .update(postTargets)
        .set({ ...patch, updatedAt: new Date() })
        .where(
          and(
            eq(postTargets.id, id),
            inArray(postTargets.status, statuses),
            opts?.scheduledAtLte
              ? lte(postTargets.scheduledAt, opts.scheduledAtLte)
              : undefined,
          ),
        )
        .returning({ id: postTargets.id })
      return rows.length > 0
    },
    async failStuck(before, message, exclude = []) {
      const rows = await db
        .update(postTargets)
        .set({
          status: 'failed',
          errorCode: UNKNOWN_OUTCOME_CODE,
          errorMessage: message,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(postTargets.status, 'publishing'),
            lt(postTargets.publishingStartedAt, before),
            exclude.length > 0
              ? notInArray(postTargets.id, [...exclude])
              : undefined,
          ),
        )
        .returning({ id: postTargets.id, pageId: postTargets.pageId })
      return rows
    },
    dueQueued(until) {
      return db
        .select({ id: postTargets.id, scheduledAt: postTargets.scheduledAt })
        .from(postTargets)
        .where(
          and(
            eq(postTargets.status, 'queued'),
            lte(postTargets.scheduledAt, until),
          ),
        )
        .orderBy(
          asc(postTargets.originalScheduledAt),
          asc(postTargets.scheduledAt),
        )
    },
    queuedForFbPush(from, to) {
      return db
        .select({ id: postTargets.id })
        .from(postTargets)
        .innerJoin(pages, eq(pages.id, postTargets.pageId))
        .where(
          and(
            eq(pages.publishMode, 'facebook'),
            eq(postTargets.status, 'queued'),
            gt(postTargets.scheduledAt, from),
            lte(postTargets.scheduledAt, to),
          ),
        )
    },
    staleScheduledOnFb(before) {
      return db
        .select({ id: postTargets.id })
        .from(postTargets)
        .where(
          and(
            eq(postTargets.status, 'scheduled_on_fb'),
            lt(postTargets.scheduledAt, before),
          ),
        )
    },
  }
}
