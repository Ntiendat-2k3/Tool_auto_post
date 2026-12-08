import type { Check } from './types'

export const NO_RULE_WITH_PENDING = 'no_rule_with_pending'

export const noRuleWithPending: Check = async (ctx) => {
  const out = []
  for (const p of await ctx.queries.pagesWithDrafts()) {
    if (await ctx.rules.getEffectiveRule(p.id)) continue
    out.push({
      code: NO_RULE_WITH_PENDING,
      scope: p.id,
      severity: 'major' as const,
      message: `Trang "${p.name}" có bài nháp nhưng chưa có quy tắc hẹn lịch`,
      fixHint: 'Đặt quy tắc hẹn lịch cho trang, nhóm hoặc mặc định chung',
      fixPath: '/schedule-rules',
    })
  }
  return out
}
