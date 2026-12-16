import type { CommentDraftItem, PublishMode } from '@tap/shared'
import { describeError } from '../../lib/describe-error'
import { HttpError } from '../../lib/http-error'
import type { GraphClient } from '../facebook/graph-client'
import { GraphError } from '../facebook/graph-error'
import {
  deleteScheduled,
  FB_COMMENT_DELAY_MS,
  FB_CONFIRM_DELAY_MS,
  FB_SCHEDULE_MAX_DAYS,
  FB_SCHEDULE_MIN_LEAD_MS,
  updateScheduled,
} from '../facebook/publishers'
import { clearShiftNote } from '../scheduling/shift-note'
import type { TargetCommentsRepository } from './target-comments.repository'
import type {
  TargetPatch,
  TargetRow,
  TargetsRepository,
} from './targets.repository'

const DAY_MS = 24 * 60 * 60_000
/** Đổi trang về `tool`: chỉ gỡ bài hẹn còn cách giờ đăng hơn 2 phút. */
const REVERT_MIN_LEAD_MS = 2 * 60_000

export type FbJobs = {
  /** Gửi job `publish-target` lúc `at`. */
  enqueue(targetId: string, at: Date): Promise<void>
  dueComment(targetId: string, at: Date): Promise<void>
  confirm(targetId: string, at: Date): Promise<void>
}

export type ModeChangeResult = { failed: { id: string; error: string }[] }

/** Patch nội dung/giờ đăng của target đã kiểm tra hợp lệ ở targets.service. */
export type ScheduledEdit = {
  renderedContent?: string
  renderedComment?: string | null
  comments?: CommentDraftItem[]
  scheduledAt?: Date
}

function fbMessage(e: unknown): string {
  if (e instanceof GraphError) return e.fbMessage ?? e.message
  return e instanceof Error ? e.message : String(e)
}

function toHttp(e: unknown): never {
  if (e instanceof GraphError)
    throw new HttpError(502, 'facebook_error', `Facebook: ${fbMessage(e)}`)
  throw e
}

const conflict = (message: string) => new HttpError(409, 'conflict', message)

/** Giữ bài đã hẹn trên Facebook khớp với target khi sửa, huỷ, đổi giờ, đổi chế độ trang. */
export function createFbScheduleSync(deps: {
  graph: GraphClient
  targets: Pick<TargetsRepository, 'list' | 'updateIf'>
  pages: {
    getPageToken(id: string): Promise<string>
    getPublishMode(id: string): Promise<PublishMode | null>
  }
  jobs: FbJobs
  targetComments?: Pick<
    TargetCommentsRepository,
    'replacePending' | 'cancelPending' | 'hasPendingOrFailed'
  >
  now?: () => Date
}) {
  const { graph, targets, pages, jobs, targetComments } = deps
  const now = deps.now ?? (() => new Date())

  async function syncTargetComments(
    targetId: string,
    normalizedComments: CommentDraftItem[] | undefined,
    legacyRenderedComment: string | null | undefined,
  ): Promise<void> {
    if (!targetComments) return
    if (normalizedComments !== undefined) {
      await targetComments.replacePending(
        targetId,
        normalizedComments.map((c) => ({
          text: c.text,
          mediaId: c.mediaId ?? null,
        })),
      )
      return
    }
    if (legacyRenderedComment !== undefined) {
      await targetComments.replacePending(
        targetId,
        legacyRenderedComment && legacyRenderedComment.trim() !== ''
          ? [{ text: legacyRenderedComment, mediaId: null }]
          : [],
      )
    }
  }

  function inWindow(kind: TargetRow['kind'], at: Date): boolean {
    const lead = at.getTime() - now().getTime()
    const maxDays = FB_SCHEDULE_MAX_DAYS[kind]
    return (
      maxDays !== undefined &&
      lead > FB_SCHEDULE_MIN_LEAD_MS &&
      lead <= maxDays * DAY_MS
    )
  }

  /** Bài đã tới (hoặc còn ≤ 2 phút tới) giờ Facebook đăng thì không sửa/huỷ nữa. */
  function requireUpcoming(row: TargetRow): string {
    if (
      !row.fbPostId ||
      row.scheduledAt.getTime() <= now().getTime() + REVERT_MIN_LEAD_MS
    )
      throw conflict('Bài đã tới giờ Facebook đăng, không sửa hoặc huỷ được')
    return row.fbPostId
  }

  async function write(id: string, patch: TargetPatch) {
    if (!(await targets.updateIf(id, ['scheduled_on_fb'], patch)))
      throw conflict('Trạng thái bài đăng không cho phép thao tác này')
  }

  return {
    /** Gửi `publish-target` ngay nếu trang đang ở chế độ `facebook` (để đẩy lịch). */
    async pushIfFacebook(pageId: string, targetId: string): Promise<void> {
      if ((await pages.getPublishMode(pageId)) === 'facebook')
        await jobs.enqueue(targetId, now())
    },

    /** Sửa nội dung/bình luận/giờ của target `scheduled_on_fb`. Lỗi Facebook ⇒ 502, giữ dữ liệu cũ. */
    async update(row: TargetRow, edit: ScheduledEdit): Promise<void> {
      const fbPostId = requireUpcoming(row)
      const token = await pages.getPageToken(row.pageId)
      const at = edit.scheduledAt
      const normalizedComments =
        edit.comments !== undefined
          ? edit.comments.filter(
              (c) => c.text.trim() !== '' || Boolean(c.mediaId),
            )
          : undefined
      const nextRenderedComment =
        normalizedComments !== undefined
          ? (normalizedComments[0]?.text ?? null)
          : edit.renderedComment
      const content: TargetPatch = {}
      if (edit.renderedContent !== undefined)
        content.renderedContent = edit.renderedContent
      if (nextRenderedComment !== undefined)
        content.renderedComment = nextRenderedComment

      if (at && !inWindow(row.kind, at)) {
        // Giờ mới ngoài khoảng Facebook cho phép: gỡ bài hẹn, quay về queued.
        await deleteScheduled(graph, fbPostId, token).catch(toHttp)
        await write(row.id, {
          ...content,
          status: 'queued',
          scheduledAt: at,
          originalScheduledAt: at,
          note: clearShiftNote(row.note),
          fbPostId: null,
          permalink: null,
          fbScheduledAt: null,
          commentDueAt: null,
        })
        await syncTargetComments(
          row.id,
          normalizedComments,
          edit.renderedComment,
        )
        await jobs.enqueue(row.id, at)
        return
      }

      const contentChanged =
        edit.renderedContent !== undefined &&
        edit.renderedContent !== row.renderedContent
      if (contentChanged || at) {
        await updateScheduled(graph, fbPostId, token, {
          message: contentChanged ? edit.renderedContent : undefined,
          at,
          kind: row.kind,
        }).catch(toHttp)
      }
      const when = at ?? row.scheduledAt
      let hasComments: boolean
      if (normalizedComments !== undefined) {
        hasComments = normalizedComments.length > 0
      } else if (edit.renderedComment !== undefined) {
        hasComments = Boolean(edit.renderedComment?.trim())
      } else {
        const hasPendingRows =
          (await targetComments?.hasPendingOrFailed(row.id)) ??
          row.comments?.some(
            (c) => c.status === 'pending' || c.status === 'failed',
          ) ??
          false
        hasComments = Boolean(row.renderedComment?.trim()) || hasPendingRows
      }
      const commentDueAt = hasComments
        ? new Date(when.getTime() + FB_COMMENT_DELAY_MS)
        : null
      await write(row.id, {
        ...content,
        ...(at
          ? {
              scheduledAt: at,
              originalScheduledAt: at,
              note: clearShiftNote(row.note),
            }
          : {}),
        commentDueAt,
      })
      await syncTargetComments(row.id, normalizedComments, edit.renderedComment)
      // Job theo sau cho giờ mới; job cũ tự bỏ qua vì giờ chưa tới.
      const commentsEdited =
        normalizedComments !== undefined || edit.renderedComment !== undefined
      if (commentDueAt && (at || commentsEdited))
        await jobs.dueComment(row.id, commentDueAt)
      if (at)
        await jobs.confirm(row.id, new Date(at.getTime() + FB_CONFIRM_DELAY_MS))
    },

    /** Huỷ target `scheduled_on_fb`: xoá trên Facebook rồi `cancelled`. Xoá lỗi ⇒ 502. */
    async cancel(row: TargetRow): Promise<void> {
      const fbPostId = requireUpcoming(row)
      const token = await pages.getPageToken(row.pageId)
      await deleteScheduled(graph, fbPostId, token).catch(toHttp)
      await write(row.id, { status: 'cancelled', commentDueAt: null })
      await targetComments?.cancelPending(row.id)
    },

    /**
     * Sau khi đổi chế độ đăng của trang.
     * - Về `tool`: gỡ các bài hẹn còn cách giờ đăng hơn 2 phút rồi đưa về `queued`;
     *   xoá lỗi thì giữ `scheduled_on_fb` và trả về trong `failed` (không để đăng trùng).
     * - Sang `facebook`: gửi `publish-target` ngay cho các target `queued` để đẩy lịch.
     */
    async onPublishModeChange(change: {
      pageId: string
      from: PublishMode
      to: PublishMode
    }): Promise<ModeChangeResult> {
      const failed: ModeChangeResult['failed'] = []
      if (change.to === 'facebook') {
        const queued = await targets.list({
          pageId: change.pageId,
          status: 'queued',
        })
        for (const t of queued) {
          try {
            await jobs.enqueue(t.id, now())
          } catch (err) {
            console.error(
              `[fb-sync] enqueue ${t.id} lỗi, cron/sweep sẽ xử lý:`,
              describeError(err),
            )
          }
        }
        return { failed }
      }

      const cutoff = now().getTime() + REVERT_MIN_LEAD_MS
      const scheduled = (
        await targets.list({ pageId: change.pageId, status: 'scheduled_on_fb' })
      ).filter((t) => t.scheduledAt.getTime() > cutoff)
      if (scheduled.length === 0) return { failed }
      let token: string
      try {
        token = await pages.getPageToken(change.pageId)
      } catch (err) {
        const error = fbMessage(err)
        return { failed: scheduled.map((t) => ({ id: t.id, error })) }
      }
      for (const t of scheduled) {
        try {
          if (t.fbPostId) await deleteScheduled(graph, t.fbPostId, token)
        } catch (err) {
          failed.push({ id: t.id, error: fbMessage(err) })
          continue
        }
        const reverted = await targets.updateIf(t.id, ['scheduled_on_fb'], {
          status: 'queued',
          fbPostId: null,
          permalink: null,
          fbScheduledAt: null,
          commentDueAt: null,
        })
        if (reverted) await jobs.enqueue(t.id, t.scheduledAt)
      }
      return { failed }
    },
  }
}

export type FbScheduleSync = ReturnType<typeof createFbScheduleSync>
