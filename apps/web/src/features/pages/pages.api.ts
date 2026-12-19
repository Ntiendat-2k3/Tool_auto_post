import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  type ApplyBulkBioBody,
  type ApplySinglePageBioBody,
  type BioBatchDto,
  bioBatchDto,
  type PageDto,
  type PublishMode,
  pageDto,
} from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

export const pageCandidateSchema = z.object({
  id: z.string(),
  name: z.string(),
  pictureUrl: z.string().nullable(),
})
export type PageCandidate = z.infer<typeof pageCandidateSchema>

export function removePages(pageIds: string[]) {
  return http('/api/pages/remove', {
    method: 'POST',
    json: { pageIds },
    schema: z.object({ removed: z.number(), skipped: z.number() }),
  })
}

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

const bioUrl = '/api/page-bio'
function postBio(path: string, json: unknown) {
  return http(bioUrl + path, { method: 'POST', json, schema: bioBatchDto })
}
export function applySinglePageBio(id: string, body: ApplySinglePageBioBody) {
  return postBio(`/page/${encodeURIComponent(id)}`, body)
}
export function applyBulkBio(body: ApplyBulkBioBody) {
  return postBio('/apply', body)
}
export function undoBioBatch(batchId: string) {
  return postBio('/undo', { batchId })
}

function active(batch?: BioBatchDto) {
  return batch?.status === 'queued' || batch?.status === 'running'
}
export function useBioMutation<T>(
  mutationFn: (input: T) => Promise<BioBatchDto>,
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (batch) => {
      client.setQueryData(['bio-batch', batch.id], batch)
      void client.invalidateQueries({ queryKey: ['bio-batches'] })
      void client.invalidateQueries({ queryKey: ['pages'] })
    },
  })
}

export function useBioBatches() {
  const client = useQueryClient()
  return useQuery({
    queryKey: ['bio-batches'],
    queryFn: async () => {
      const list = await http(`${bioUrl}/batches`, {
        schema: z.array(bioBatchDto),
      })
      if (
        client
          .getQueryData<BioBatchDto[]>(['bio-batches'])
          ?.some(
            (b) =>
              active(b) &&
              list.some((next) => next.id === b.id && !active(next)),
          )
      ) {
        void client.invalidateQueries({ queryKey: ['pages'] })
      }
      return list
    },
    refetchInterval: (q) => (q.state.data?.some(active) ? 2000 : false),
  })
}
export function useBioBatch(id?: string) {
  const client = useQueryClient()
  return useQuery({
    queryKey: ['bio-batch', id],
    enabled: !!id,
    queryFn: async () => {
      const batch = await http(`${bioUrl}/batches/${id}`, {
        schema: bioBatchDto,
      })
      if (!active(batch)) {
        void client.invalidateQueries({ queryKey: ['pages'] })
        void client.invalidateQueries({ queryKey: ['bio-batches'] })
      }
      return batch
    },
    refetchInterval: (q) => (active(q.state.data) ? 2000 : false),
  })
}
