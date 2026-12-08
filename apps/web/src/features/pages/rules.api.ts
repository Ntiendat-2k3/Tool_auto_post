import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ScheduleRule, scheduleRuleSchema } from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

export type RuleSource = 'page' | 'group' | 'global'
export type RuleTarget = { type: 'page' | 'group'; id: string }

const effectiveSchema = z.object({
  rule: scheduleRuleSchema.nullable(),
  source: z.enum(['page', 'group', 'global']).nullable(),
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

/** Xoá quy tắc riêng: trang quay về quy tắc của nhóm (hoặc mặc định chung). */
export function removeOwnRule(type: 'page' | 'group', id: string) {
  return http(`/api/rules/${type}/${enc(id)}`, { method: 'DELETE' })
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
    mutationFn: (v: { type: 'page' | 'group'; id: string }) =>
      removeOwnRule(v.type, v.id),
    onSuccess: invalidate,
  })
}

/** Quy tắc riêng của trang/nhóm (không kế thừa); null nếu chưa đặt. */
export function fetchOwnRule(
  type: 'page' | 'group',
  id: string,
): Promise<ScheduleRule | null> {
  return http(`/api/rules/${type}/${enc(id)}`, {
    schema: z.object({ rule: scheduleRuleSchema.nullable() }),
  }).then((r) => r.rule)
}

export function useOwnRule(type: 'page' | 'group', id: string | null) {
  return useQuery({
    queryKey: ['rules', 'own', type, id ?? ''],
    queryFn: () => fetchOwnRule(type, id ?? ''),
    enabled: id !== null,
  })
}

/** Quy tắc mặc định chung (cấp cuối của trang → nhóm → mặc định chung). */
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
