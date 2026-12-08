import {
  type TargetDto,
  type TargetStatus,
  targetDto,
  type UpdateTarget,
} from '@tap/shared'
import { z } from 'zod'
import { ApiError, http } from '../../shared/lib/http'
import { CONFLICT_MESSAGE } from './target-actions'

const variantSchema = z.object({
  renderedContent: z.string(),
  renderedComment: z.string().nullable(),
})
export type Variant = z.infer<typeof variantSchema>

export type TargetFilter = { pageId?: string; status?: TargetStatus }

const enc = encodeURIComponent

export function fetchTargets(filter: TargetFilter = {}): Promise<TargetDto[]> {
  const qs = new URLSearchParams()
  if (filter.pageId) qs.set('pageId', filter.pageId)
  if (filter.status) qs.set('status', filter.status)
  const q = qs.toString()
  return http(`/api/targets${q ? `?${q}` : ''}`, {
    schema: z.array(targetDto),
  })
}

// 409 nghĩa là bài đã chuyển trạng thái, đổi sang thông báo thống nhất.
async function guard<T>(run: Promise<T>): Promise<T> {
  try {
    return await run
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      throw new ApiError(409, e.code, CONFLICT_MESSAGE)
    }
    throw e
  }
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

export function fetchVariant(id: string): Promise<Variant> {
  return guard(
    http(`/api/targets/${enc(id)}/variant`, { schema: variantSchema }),
  )
}
