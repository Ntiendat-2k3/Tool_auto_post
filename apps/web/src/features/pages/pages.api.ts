import { type PageDto, type PublishMode, pageDto } from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

export const pageCandidateSchema = z.object({
  id: z.string(),
  name: z.string(),
  pictureUrl: z.string().nullable(),
})
export type PageCandidate = z.infer<typeof pageCandidateSchema>

export function fetchPages(): Promise<PageDto[]> {
  return http('/api/pages', { schema: z.array(pageDto) })
}

export function fetchCandidates(userToken: string): Promise<PageCandidate[]> {
  return http('/api/pages/candidates', {
    method: 'POST',
    json: { userToken },
    schema: z.array(pageCandidateSchema),
  })
}

export function importPages(
  userToken: string,
  pageIds: string[],
): Promise<PageDto[]> {
  return http('/api/pages/import', {
    method: 'POST',
    json: { userToken, pageIds },
    schema: z.array(pageDto),
  })
}

export function setPageStatus(id: string, status: string): Promise<PageDto> {
  return http(`/api/pages/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    json: { status },
    schema: pageDto,
  })
}

export function checkPage(id: string): Promise<PageDto> {
  return http(`/api/pages/${encodeURIComponent(id)}/check`, {
    method: 'POST',
    schema: pageDto,
  })
}

const publishModeResult = z.object({
  page: pageDto,
  failed: z.array(z.object({ id: z.string(), error: z.string() })),
})
export type PublishModeResult = z.infer<typeof publishModeResult>

/** Đổi chế độ đăng. `failed` = bài hẹn trên Facebook không xoá được (khi về tool). */
export function setPublishMode(
  id: string,
  publishMode: PublishMode,
): Promise<PublishModeResult> {
  return http(`/api/pages/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    json: { publishMode },
    schema: publishModeResult,
  })
}
