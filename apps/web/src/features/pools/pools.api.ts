import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  type AddImagePoolItemsBody,
  type AssignmentMode,
  type CommentImageMode,
  type GenerateCaptionsBody,
  generateCaptionsResponseDto,
  type LinkFormatRule,
  linkFormatRuleSchema,
  type PoolAssignmentDto,
  type PoolDto,
  type PoolItemDto,
  type PoolKind,
  type PoolStrategy,
  type PoolSummary,
  poolAssignmentDto,
  poolDto,
  poolItemDto,
  poolSummarySchema,
} from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'
import { type MediaUpload, uploadMedia } from '../composer/composer.api'

const enc = encodeURIComponent

export { type PoolSummary, poolSummarySchema }

export const POOL_KIND_LABEL: Record<PoolKind, string> = {
  caption: 'Caption',
  comment: 'Comment',
  link: 'Link',
  bio: 'Tiểu sử',
  comment_image: 'Ảnh Comment',
}

export const POOL_STRATEGY_LABEL: Record<PoolStrategy, string> = {
  random: 'Ngẫu nhiên',
  sequential: 'Khớp STT',
}

export function fetchPools(): Promise<PoolDto[]> {
  return http('/api/pools', { schema: z.array(poolDto) })
}

export function createPool(
  kind: PoolKind,
  name: string,
  strategy?: PoolStrategy,
): Promise<PoolDto> {
  return http('/api/pools', {
    method: 'POST',
    json: { kind, name, ...(strategy !== undefined ? { strategy } : {}) },
    schema: poolDto,
  })
}

export type PoolUpdatePatch = {
  name?: string
  strategy?: PoolStrategy
  linkedLinkPoolId?: string | null
}

export function updatePool(
  id: string,
  patch: PoolUpdatePatch,
): Promise<PoolDto> {
  return http(`/api/pools/${enc(id)}`, {
    method: 'PATCH',
    json: patch,
    schema: poolDto,
  })
}

export function renamePool(id: string, name: string): Promise<PoolDto> {
  return updatePool(id, { name })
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
  input: string[] | string,
): Promise<{ added: number }> {
  return http(`/api/pools/${enc(id)}/items`, {
    method: 'POST',
    json: typeof input === 'string' ? { rawText: input } : { texts: input },
    schema: z.object({ added: z.number().int() }),
  })
}

export function uploadCommentImage(file: File): Promise<MediaUpload> {
  return uploadMedia(file, 'image')
}

export function addImagePoolItems(
  id: string,
  items: AddImagePoolItemsBody['items'],
): Promise<{ added: number }> {
  return http(`/api/pools/${enc(id)}/image-items`, {
    method: 'POST',
    json: { items },
    schema: z.object({ added: z.number().int() }),
  })
}

export function replacePoolItems(
  id: string,
  input: string[] | string,
): Promise<{ added: number; total: number }> {
  return http(`/api/pools/${enc(id)}/items/replace`, {
    method: 'POST',
    json: typeof input === 'string' ? { rawText: input } : { texts: input },
    schema: z.object({ added: z.number().int(), total: z.number().int() }),
  })
}

export type ImportPoolItemsInput =
  | { items: { seq: number; text: string }[]; mode: 'append' }
  | {
      rawText: string
      format: 'txt' | 'csv'
      mode: 'append' | 'replace'
    }

export function importPoolItems(
  id: string,
  input: ImportPoolItemsInput,
): Promise<{ added: number; updated: number; total: number }> {
  return http(`/api/pools/${enc(id)}/items/import`, {
    method: 'POST',
    json: input,
    schema: z.object({
      added: z.number().int(),
      updated: z.number().int(),
      total: z.number().int(),
    }),
  })
}

export function clearPoolItems(id: string) {
  return http(`/api/pools/${enc(id)}/items`, { method: 'DELETE' })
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
  mode?: AssignmentMode | null
  linkPoolId?: string | null
  commentCount?: number | null
  imageMode?: CommentImageMode | null
  imagePoolId?: string | null
  imageCount?: number | null
}

export type PoolAssignPayload = PoolAssignment

export type BulkPoolAssignment = {
  ownerType: 'page' | 'group'
  ownerIds: string[]
  kind: PoolKind
  poolId: string | null
  mode?: AssignmentMode | null
  linkPoolId?: string | null
  commentCount?: number | null
  imageMode?: CommentImageMode | null
  imagePoolId?: string | null
  imageCount?: number | null
}

export function assignPool(input: PoolAssignment) {
  return http('/api/pools/assign', { method: 'PUT', json: input })
}

export function assignBulk(input: BulkPoolAssignment) {
  return http('/api/pools/assign-bulk', { method: 'PUT', json: input })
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

export function fetchLinkFormat(): Promise<LinkFormatRule[]> {
  return http('/api/pools/link-format', {
    schema: z.object({ list: z.array(linkFormatRuleSchema) }),
  }).then((res) => res.list)
}

export function saveLinkFormat(
  list: LinkFormatRule[],
): Promise<LinkFormatRule[]> {
  return http('/api/pools/link-format', {
    method: 'PUT',
    json: { list },
    schema: z.object({ list: z.array(linkFormatRuleSchema) }),
  }).then((res) => res.list)
}

export type LinkFormatTestResult = {
  suggested: LinkFormatRule | null
  restored: string
}

export function testLinkFormat(
  text: string,
  rules?: LinkFormatRule[],
): Promise<LinkFormatTestResult> {
  return http('/api/pools/link-format/test', {
    method: 'POST',
    json: { text, ...(rules !== undefined ? { rules } : {}) },
    schema: z.object({
      suggested: linkFormatRuleSchema.nullable(),
      restored: z.string(),
    }),
  })
}

export function previewSpintax(input: {
  text: string
  count?: number
  caption?: string
  link?: string
}): Promise<string[]> {
  return http('/api/pools/spintax-preview', {
    method: 'POST',
    json: input,
    schema: z.object({ variants: z.array(z.string()) }),
  }).then((res) => res.variants)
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

export function useLinkFormat() {
  return useQuery({
    queryKey: ['pools', 'link-format'],
    queryFn: fetchLinkFormat,
  })
}

// Mọi thay đổi kho đều làm đổi số mục, danh sách mục, dòng gán và kho hiệu lực của trang.
function useInvalidatePools() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['pools'] })
}

export function useAddImagePoolItems() {
  const onSuccess = useInvalidatePools()
  return useMutation({
    mutationFn: (v: { id: string; items: AddImagePoolItemsBody['items'] }) =>
      addImagePoolItems(v.id, v.items),
    onSuccess,
  })
}

export function usePoolMutations() {
  const qc = useQueryClient()
  const onSuccess = useInvalidatePools()
  const create = useMutation({
    mutationFn: (v: {
      kind: PoolKind
      name: string
      strategy?: PoolStrategy
    }) => createPool(v.kind, v.name, v.strategy),
    onSuccess,
  })
  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => renamePool(v.id, v.name),
    onSuccess,
  })
  const update = useMutation({
    mutationFn: (v: { id: string; patch: PoolUpdatePatch }) =>
      updatePool(v.id, v.patch),
    onSuccess,
  })
  const remove = useMutation({ mutationFn: deletePool, onSuccess })
  const addItems = useMutation({
    mutationFn: (v: { id: string; texts: string[] | string }) =>
      addPoolItems(v.id, v.texts),
    onSuccess,
  })
  const addImageItems = useMutation({
    mutationFn: (v: { id: string; items: AddImagePoolItemsBody['items'] }) =>
      addImagePoolItems(v.id, v.items),
    onSuccess,
  })
  const replaceItems = useMutation({
    mutationFn: (v: { id: string; texts: string[] | string }) =>
      replacePoolItems(v.id, v.texts),
    onSuccess,
  })
  const importItems = useMutation({
    mutationFn: ({ id, ...input }: { id: string } & ImportPoolItemsInput) =>
      importPoolItems(id, input),
    onSuccess,
  })
  const clearItems = useMutation({ mutationFn: clearPoolItems, onSuccess })
  const removeItem = useMutation({
    mutationFn: (v: { id: string; itemId: string }) =>
      removePoolItem(v.id, v.itemId),
    onSuccess,
  })
  const assign = useMutation({ mutationFn: assignPool, onSuccess })
  const saveRules = useMutation({
    mutationFn: saveLinkFormat,
    onSuccess: (next) => {
      qc.setQueryData(['pools', 'link-format'], next)
      return qc.invalidateQueries({ queryKey: ['pools', 'link-format'] })
    },
  })
  const testRules = useMutation({
    mutationFn: (v: { text: string; rules?: LinkFormatRule[] }) =>
      testLinkFormat(v.text, v.rules),
  })
  const spintaxPreview = useMutation({
    mutationFn: previewSpintax,
  })
  const assignMany = useMutation({ mutationFn: assignBulk, onSuccess })
  return {
    create,
    rename,
    update,
    remove,
    addItems,
    addImageItems,
    replaceItems,
    importItems,
    clearItems,
    removeItem,
    assign,
    assignBulk: assignMany,
    saveLinkFormat: saveRules,
    testLinkFormat: testRules,
    previewSpintax: spintaxPreview,
  }
}
export function generateCaptions(input: GenerateCaptionsBody) {
  return http('/api/caption-ai/generate', {
    method: 'POST',
    json: input,
    schema: generateCaptionsResponseDto,
  })
}
