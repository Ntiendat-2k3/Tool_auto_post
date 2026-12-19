import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ScheduleRule, scheduleRuleSchema } from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

export type RuleSource = 'page' | 'global'
export type RuleTarget = { type: 'page'; id: string }

const effectiveSchema = z.object({
  rule: scheduleRuleSchema.nullable(),
  source: z.enum(['page', 'global']).nullable(),
})
export type EffectiveRule = z.infer<typeof effectiveSchema>

const enc = encodeURIComponent

export function fetchEffectiveRule(pageId: string): Promise<EffectiveRule> {
  return http(`/api/rules/effective/${enc(pageId)}`, {
    schema: effectiveSchema,
  })
}

export function applyRule(
  targets: RuleTarget[],
  rule: ScheduleRule,
): Promise<{ applied: number }> {
  return http('/api/rules', {
    method: 'PUT',
    json: { targets, rule },
    schema: z.object({ applied: z.number() }),
  })
}

/** Xoá quy tắc riêng: trang quay về mặc định chung. */
export function removeOwnRule(type: 'page', id: string) {
  return http(`/api/rules/${type}/${enc(id)}`, { method: 'DELETE' })
}

/** Giờ đăng dự kiến 3 ngày tới nếu trang dùng `rule` (có thể chưa lưu). */
export function previewRule(
  pageId: string,
  rule: ScheduleRule,
): Promise<{ times: string[] }> {
  return http('/api/rules/preview', {
    method: 'POST',
    json: { pageId, rule },
    schema: z.object({ times: z.array(z.string()) }),
  })
}

export function useRulePreview(
  pageId: string | null,
  rule: ScheduleRule | null,
) {
  return useQuery({
    queryKey: ['rule-preview', pageId, rule],
    queryFn: () => previewRule(pageId ?? '', rule as ScheduleRule),
    enabled: pageId !== null && rule !== null,
  })
}

export const effectiveRuleKey = (pageId: string) =>
  ['rules', 'effective', pageId] as const

export function useEffectiveRule(pageId: string | null) {
  return useQuery({
    queryKey: effectiveRuleKey(pageId ?? ''),
    queryFn: () => fetchEffectiveRule(pageId ?? ''),
    enabled: pageId !== null,
  })
}

function useInvalidateRules() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['rules'] }),
      qc.invalidateQueries({ queryKey: ['pages'] }),
    ])
}

export function useApplyRule() {
  const invalidate = useInvalidateRules()
  return useMutation({
    mutationFn: (v: { targets: RuleTarget[]; rule: ScheduleRule }) =>
      applyRule(v.targets, v.rule),
    onSuccess: invalidate,
  })
}

export function useRemoveOwnRule() {
  const invalidate = useInvalidateRules()
  return useMutation({
    mutationFn: (v: { type: 'page'; id: string }) =>
      removeOwnRule(v.type, v.id),
    onSuccess: invalidate,
  })
}

/** Quy tắc riêng của trang (không kế thừa); null nếu chưa đặt. */
export function fetchOwnRule(
  type: 'page',
  id: string,
): Promise<ScheduleRule | null> {
  return http(`/api/rules/${type}/${enc(id)}`, {
    schema: z.object({ rule: scheduleRuleSchema.nullable() }),
  }).then((r) => r.rule)
}

export function useOwnRule(type: 'page', id: string | null) {
  return useQuery({
    queryKey: ['rules', 'own', type, id ?? ''],
    queryFn: () => fetchOwnRule(type, id ?? ''),
    enabled: id !== null,
  })
}

/** Quy tắc mặc định chung (cấp cuối của trang → mặc định chung). */
export function fetchGlobalRule(): Promise<ScheduleRule | null> {
  return http('/api/rules/global', {
    schema: z.object({ rule: scheduleRuleSchema.nullable() }),
  }).then((r) => r.rule)
}

export function saveGlobalRule(rule: ScheduleRule) {
  return http('/api/rules/global', {
    method: 'PUT',
    json: { rule },
    schema: z.object({ rule: scheduleRuleSchema }),
  })
}

export function useGlobalRule() {
  return useQuery({ queryKey: ['rules', 'global'], queryFn: fetchGlobalRule })
}

export function useSaveGlobalRule() {
  const invalidate = useInvalidateRules()
  return useMutation({ mutationFn: saveGlobalRule, onSuccess: invalidate })
}
