import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  type PoolAssignmentDto,
  type PoolDto,
  type PoolItemDto,
  type PoolKind,
  poolAssignmentDto,
  poolDto,
  poolItemDto,
} from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

const enc = encodeURIComponent

export const POOL_KIND_LABEL: Record<PoolKind, string> = {
  caption: 'Caption',
  comment: 'Comment',
  link: 'Link',
}

const summaryEntry = z
  .object({ poolName: z.string(), itemCount: z.number().int() })
  .nullable()
export const poolSummarySchema = z.object({
  caption: summaryEntry,
  comment: summaryEntry,
  link: summaryEntry,
})
/** Kho sẽ bốc cho một trang theo từng loại (trang → nhóm); null = không có kho. */
export type PoolSummary = z.infer<typeof poolSummarySchema>

export function fetchPools(): Promise<PoolDto[]> {
  return http('/api/pools', { schema: z.array(poolDto) })
}

export function createPool(kind: PoolKind, name: string): Promise<PoolDto> {
  return http('/api/pools', {
    method: 'POST',
    json: { kind, name },
    schema: poolDto,
  })
}

export function renamePool(id: string, name: string): Promise<PoolDto> {
  return http(`/api/pools/${enc(id)}`, {
    method: 'PATCH',
    json: { name },
    schema: poolDto,
  })
}

export function deletePool(id: string) {
  return http(`/api/pools/${enc(id)}`, { method: 'DELETE' })
}

export function fetchPoolItems(id: string): Promise<PoolItemDto[]> {
  return http(`/api/pools/${enc(id)}/items`, {
    schema: z.array(poolItemDto),
  })
}

export function addPoolItems(
  id: string,
  texts: string[],
): Promise<{ added: number }> {
  return http(`/api/pools/${enc(id)}/items`, {
    method: 'POST',
    json: { texts },
    schema: z.object({ added: z.number().int() }),
  })
}

export function removePoolItem(id: string, itemId: string) {
  return http(`/api/pools/${enc(id)}/items/${enc(itemId)}`, {
    method: 'DELETE',
  })
}

export type PoolAssignment = {
  ownerType: 'page' | 'group'
  ownerId: string
  kind: PoolKind
  /** null = bỏ gán. */
  poolId: string | null
}

export function assignPool(input: PoolAssignment) {
  return http('/api/pools/assign', { method: 'PUT', json: input })
}

export function fetchPoolAssignments(): Promise<PoolAssignmentDto[]> {
  return http('/api/pools/assignments', {
    schema: z.array(poolAssignmentDto),
  })
}

export function fetchPoolSummary(pageId: string): Promise<PoolSummary> {
  return http(`/api/pages/${enc(pageId)}/pool-summary`, {
    schema: poolSummarySchema,
  })
}

export const poolSummaryKey = (pageId: string) =>
  ['pools', 'summary', pageId] as const

export function usePools() {
  return useQuery({ queryKey: ['pools', 'list'], queryFn: fetchPools })
}

export function usePoolItems(id: string | null) {
  return useQuery({
    queryKey: ['pools', 'items', id],
    queryFn: () => fetchPoolItems(id as string),
    enabled: id !== null,
  })
}

export function usePoolAssignments() {
  return useQuery({
    queryKey: ['pools', 'assignments'],
    queryFn: fetchPoolAssignments,
  })
}

// Mọi thay đổi kho đều làm đổi số mục, danh sách mục, dòng gán và kho hiệu lực của trang.
function useInvalidatePools() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['pools'] })
}

export function usePoolMutations() {
  const onSuccess = useInvalidatePools()
  const create = useMutation({
    mutationFn: (v: { kind: PoolKind; name: string }) =>
      createPool(v.kind, v.name),
    onSuccess,
  })
  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => renamePool(v.id, v.name),
    onSuccess,
  })
  const remove = useMutation({ mutationFn: deletePool, onSuccess })
  const addItems = useMutation({
    mutationFn: (v: { id: string; texts: string[] }) =>
      addPoolItems(v.id, v.texts),
    onSuccess,
  })
  const removeItem = useMutation({
    mutationFn: (v: { id: string; itemId: string }) =>
      removePoolItem(v.id, v.itemId),
    onSuccess,
  })
  const assign = useMutation({ mutationFn: assignPool, onSuccess })
  return { create, rename, remove, addItems, removeItem, assign }
}
