import {
  MAX_CONTENT_LENGTH,
  type PageDto,
  renderSpintax,
  type ScheduleRule,
  type TargetDto,
  type TargetStatus,
  type UpdateTarget,
} from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import { planSchedule, ScheduleError } from '../scheduling/plan-schedule'
import { clearShiftNote } from '../scheduling/shift-note'
import type { FbScheduleSync } from './fb-schedule-sync'
import type { PostLookup } from './posts.repository'
import type {
  TargetPatch,
  TargetRow,
  TargetsRepository,
} from './targets.repository'

const EDITABLE: TargetStatus[] = ['queued', 'failed', 'missed']
const RETRYABLE: TargetStatus[] = ['failed', 'missed']
/** Bài nháp sửa nội dung và huỷ được; giờ đăng thì phải qua "Xếp lịch". */
const DRAFT_OK: TargetStatus[] = [...EDITABLE, 'draft']
const DAY_MS = 24 * 60 * 60_000

const bad = (message: string) => new HttpError(400, 'invalid_input', message)

function toDto(r: TargetRow): TargetDto {
  return {
    ...r,
    scheduledAt: r.scheduledAt.toISOString(),
    originalScheduledAt: r.originalScheduledAt.toISOString(),
    renderedContent: r.renderedContent ?? '',
    publishedAt: r.publishedAt?.toISOString() ?? null,
  }
}

export function createTargetsService(deps: {
  targets: TargetsRepository
  posts: PostLookup
  pages: { list(): Promise<PageDto[]> }
  enqueue: (targetId: string, at: Date) => Promise<void>
  /** Quy tắc hiệu lực (trang → nhóm → mặc định chung), dùng cho "Xếp lịch" bài nháp. */
  rules: { getEffectiveRule(pageId: string): Promise<ScheduleRule | null> }
  /** Giờ của các target queued/publishing theo trang (posts.repository). */
  busyByPage(pageIds: string[]): Promise<Record<string, Date[]>>
  /** Đồng bộ với bài đã hẹn trên Facebook (chế độ `facebook`). */
  fbSync?: FbScheduleSync
  now?: () => Date
  rng?: () => number
}) {
  const { targets, posts, pages, enqueue, fbSync } = deps

  /** Enqueue lúc `at`; trang chế độ `facebook` thì gửi thêm job ngay để đẩy lịch. */
  async function enqueueAt(row: TargetRow, at: Date) {
    await enqueue(row.id, at)
    await fbSync?.pushIfFacebook(row.pageId, row.id)
  }
  const now = deps.now ?? (() => new Date())
  const rng = deps.rng ?? Math.random

  async function load(id: string): Promise<TargetRow> {
    const row = await targets.get(id)
    if (!row) throw new HttpError(404, 'not_found', 'Không tìm thấy bài đăng')
    return row
  }

  /** Ghi có điều kiện; 0 dòng ⇒ 404 nếu id không tồn tại, ngược lại 409. */
  async function write(
    id: string,
    statuses: TargetStatus[],
    patch: TargetPatch,
  ): Promise<TargetRow> {
    if (!(await targets.updateIf(id, statuses, patch))) {
      await load(id)
      throw new HttpError(
        409,
        'conflict',
        'Trạng thái bài đăng không cho phép thao tác này',
      )
    }
    return load(id)
  }

  return {
    async list(filter: {
      pageId?: string
      status?: TargetStatus
      groupId?: string
      limit?: number
    }) {
      return (await targets.list(filter)).map(toDto)
    },

    async cancel(id: string): Promise<TargetDto> {
      const row = await load(id)
      if (row.status === 'scheduled_on_fb' && fbSync) {
        await fbSync.cancel(row)
        return toDto(await load(id))
      }
      return toDto(await write(id, DRAFT_OK, { status: 'cancelled' }))
    },

    async retry(id: string, at?: Date): Promise<TargetDto> {
      const current = now()
      if (at && at.getTime() < current.getTime())
        throw bad('Giờ đăng đã ở quá khứ')
      const when = at ?? current
      const prev = await load(id)
      const row = await write(id, RETRYABLE, {
        status: 'queued',
        attempts: 0,
        scheduledAt: when,
        originalScheduledAt: when,
        errorCode: null,
        errorMessage: null,
        // Giờ mới do người dùng đặt: đếm lại số lần dời từ đầu.
        note: clearShiftNote(prev.note),
      })
      await enqueueAt(row, when)
      return toDto(row)
    },

    async update(id: string, patch: UpdateTarget): Promise<TargetDto> {
      const row = await load(id)
      const onFb = row.status === 'scheduled_on_fb' && fbSync !== undefined
      if (!onFb && !DRAFT_OK.includes(row.status)) {
        throw new HttpError(
          409,
          'conflict',
          'Trạng thái bài đăng không cho phép thao tác này',
        )
      }
      if (row.status === 'draft' && patch.scheduledAt !== undefined)
        throw bad('Bài nháp chưa có lịch, hãy dùng "Xếp lịch"')
      if (
        patch.renderedContent !== undefined &&
        patch.renderedContent.length > MAX_CONTENT_LENGTH
      )
        throw bad(`Nội dung vượt quá ${MAX_CONTENT_LENGTH} ký tự`)
      if ((patch.renderedComment?.length ?? 0) > MAX_CONTENT_LENGTH)
        throw bad(`Bình luận vượt quá ${MAX_CONTENT_LENGTH} ký tự`)
      if (onFb) {
        const at =
          patch.scheduledAt !== undefined
            ? new Date(patch.scheduledAt)
            : undefined
        if (at && at.getTime() < now().getTime())
          throw bad('Giờ đăng đã ở quá khứ')
        await fbSync.update(row, {
          renderedContent: patch.renderedContent,
          renderedComment: patch.renderedComment,
          scheduledAt: at,
        })
        return toDto(await load(id))
      }
      const set: TargetPatch = {}
      if (patch.renderedContent !== undefined)
        set.renderedContent = patch.renderedContent
      if (patch.renderedComment !== undefined)
        set.renderedComment = patch.renderedComment
      let at: Date | undefined
      if (patch.scheduledAt !== undefined) {
        at = new Date(patch.scheduledAt)
        if (at.getTime() < now().getTime()) throw bad('Giờ đăng đã ở quá khứ')
        set.scheduledAt = at
        set.originalScheduledAt = at
        set.note = clearShiftNote(row.note)
        if (row.status !== 'queued') {
          set.status = 'queued'
          set.attempts = 0
          set.errorCode = null
          set.errorMessage = null
        }
      }
      const updated = await write(id, [row.status], set)
      if (at) await enqueueAt(updated, at)
      return toDto(updated)
    },

    /**
     * Xếp lịch bài nháp theo quy tắc hiệu lực của trang, tính giờ giống lúc tạo
     * bài với chế độ 'rule' rồi đưa về queued và enqueue. Không phải nháp ⇒ 409.
     */
    async schedule(id: string): Promise<TargetDto> {
      const row = await load(id)
      if (row.status !== 'draft')
        throw new HttpError(409, 'conflict', 'Chỉ xếp lịch được bài nháp')
      const rule = await deps.rules.getEffectiveRule(row.pageId)
      if (!rule)
        throw bad(
          `Trang "${row.pageName}" chưa có quy tắc hẹn lịch. Hãy đặt quy tắc cho trang, nhóm hoặc mặc định chung trước.`,
        )
      const busy = (await deps.busyByPage([row.pageId]))[row.pageId] ?? []
      const last = busy.length
        ? new Date(Math.max(...busy.map((d) => d.getTime())))
        : null
      let planned: { scheduledAt: Date } | undefined
      try {
        ;[planned] = planSchedule({
          mode: 'rule',
          pageIds: [row.pageId],
          now: now(),
          spacing: { minMinutes: 0, maxMinutes: 0 },
          slotsByPage: {},
          rulesByPage: { [row.pageId]: rule },
          lastByPage: { [row.pageId]: last },
          busyByPage: { [row.pageId]: busy },
          rng,
        })
      } catch (e) {
        if (e instanceof ScheduleError && e.code === 'no_slots')
          throw bad(
            `Trang "${row.pageName}" chưa có khung giờ phù hợp trong 14 ngày tới`,
          )
        throw e
      }
      if (!planned) throw bad('Không tính được giờ đăng')
      const updated = await write(id, ['draft'], {
        status: 'queued',
        scheduledAt: planned.scheduledAt,
        originalScheduledAt: planned.scheduledAt,
      })
      await enqueueAt(updated, planned.scheduledAt)
      return toDto(updated)
    },

    async freshVariant(
      id: string,
    ): Promise<{ renderedContent: string; renderedComment: string | null }> {
      const row = await load(id)
      const post = await posts.get(row.postId)
      if (!post) throw new HttpError(404, 'not_found', 'Không tìm thấy bài gốc')
      const current = now()
      const link = post.linkUrl ?? undefined
      const renderedContent = renderSpintax(post.content, rng, {
        now: current,
        link,
      })
      const caption = renderedContent || row.renderedContent || undefined
      return {
        renderedContent,
        renderedComment: post.firstComment
          ? renderSpintax(post.firstComment, rng, {
              now: current,
              caption,
              link,
            })
          : null,
      }
    },

    async dashboard() {
      const from = now()
      const [upcoming, recent, failedCount, allPages] = await Promise.all([
        targets.upcoming(from, new Date(from.getTime() + DAY_MS)),
        targets.recentPublished(10),
        targets.failedCount(),
        pages.list(),
      ])
      return {
        upcoming24h: upcoming.map(toDto),
        recentPublished: recent.map(toDto),
        failedCount,
        invalidPages: allPages.filter((p) => p.status === 'token_invalid'),
      }
    },
  }
}

export type TargetsService = ReturnType<typeof createTargetsService>
