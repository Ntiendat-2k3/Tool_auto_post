import {
  type BackfillCommentsBody,
  renderedCommentItemSchema,
  type TargetDto,
  type TargetStatus,
  targetDto,
  type UpdateTarget,
} from '@tap/shared'
import { z } from 'zod'
import { env } from '../../shared/config/env'
import { ApiError, http } from '../../shared/lib/http'
import { CONFLICT_MESSAGE } from './target-actions'

const variantSchema = z.object({
  renderedContent: z.string(),
  renderedComment: z.string().nullable(),
  renderedComments: z.array(renderedCommentItemSchema).optional(),
})
export type Variant = z.infer<typeof variantSchema>

export const backfillCommentsResultSchema = z.object({
  queued: z.number().int(),
  skipped: z.number().int(),
  skippedReasons: z.record(z.string(), z.string()),
  targetIds: z.array(z.string()),
})
export type BackfillCommentsResult = z.infer<
  typeof backfillCommentsResultSchema
>

export type TargetFilter = {
  targetId?: string
  pageId?: string
  status?: TargetStatus
  groupId?: string
}

const enc = encodeURIComponent

function filterQuery(filter: TargetFilter): string {
  const qs = new URLSearchParams()
  if (filter.targetId) qs.set('targetId', filter.targetId)
  if (filter.pageId) qs.set('pageId', filter.pageId)
  if (filter.status) qs.set('status', filter.status)
  if (filter.groupId) qs.set('groupId', filter.groupId)
  const q = qs.toString()
  return q ? `?${q}` : ''
}

export function fetchTargets(filter: TargetFilter = {}): Promise<TargetDto[]> {
  return http(`/api/targets${filterQuery(filter)}`, {
    schema: z.array(targetDto),
  })
}

/** Tải CSV theo bộ lọc đang chọn (trình duyệt tự lưu file nhờ content-disposition). */
export function downloadTargetsCsv(filter: TargetFilter) {
  const a = document.createElement('a')
  a.href = `${env.apiBase}/api/targets/export.csv${filterQuery(filter)}`
  a.download = ''
  document.body.appendChild(a)
  a.click()
  a.remove()
}

/** Xoá ngay file của bài đã đăng (không chờ hạn `cleanupAfterDays`). */
export function cleanupPublishedMedia() {
  return http('/api/media/cleanup-now', {
    method: 'POST',
    schema: z.object({ deleted: z.number(), freedBytes: z.number() }),
  })
}

// 409 nghĩa là bài đã chuyển trạng thái. Máy chủ có gửi thông báo riêng thì giữ
// nguyên (vd. "Chỉ xếp lịch được bài nháp"), không thì dùng thông báo thống nhất.
async function guard<T>(run: Promise<T>): Promise<T> {
  try {
    return await run
  } catch (e) {
    if (e instanceof ApiError && e.status === 409 && e.code === 'unknown') {
      throw new ApiError(409, e.code, CONFLICT_MESSAGE)
    }
    throw e
  }
}

export function removeFromQueue(targetIds: string[]) {
  return http('/api/targets/remove', {
    method: 'POST',
    json: { targetIds },
    schema: z.object({ removed: z.number().int(), skipped: z.number().int() }),
  })
}

export function cancelTarget(id: string): Promise<TargetDto> {
  return guard(
    http(`/api/targets/${enc(id)}/cancel`, {
      method: 'POST',
      schema: targetDto,
    }),
  )
}

export function retryTarget(id: string, at?: string): Promise<TargetDto> {
  return guard(
    http(`/api/targets/${enc(id)}/retry`, {
      method: 'POST',
      json: at ? { at } : {},
      schema: targetDto,
    }),
  )
}

export function updateTarget(
  id: string,
  body: UpdateTarget,
): Promise<TargetDto> {
  return guard(
    http(`/api/targets/${enc(id)}`, {
      method: 'PATCH',
      json: body,
      schema: targetDto,
    }),
  )
}

/** Xếp lịch bài nháp theo quy tắc hẹn lịch của trang (lỗi giữ nguyên lời máy chủ). */
export function scheduleTarget(id: string): Promise<TargetDto> {
  return http(`/api/targets/${enc(id)}/schedule`, {
    method: 'POST',
    schema: targetDto,
  })
}

export function fetchVariant(id: string): Promise<Variant> {
  return guard(
    http(`/api/targets/${enc(id)}/variant`, { schema: variantSchema }),
  )
}

export function backfillComments(
  body: BackfillCommentsBody,
): Promise<BackfillCommentsResult> {
  return http('/api/targets/backfill-comment', {
    method: 'POST',
    json: body,
    schema: backfillCommentsResultSchema,
  })
}
