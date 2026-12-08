import { type ScheduleRule, scheduleRuleSchema } from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import type {
  EffectiveRule,
  RuleOwnerType,
  RulesRepository,
} from './rules.repository'

export type RuleTarget = { type: RuleOwnerType; id: string }

/** Kiểm tra quy tắc theo schema dùng chung; sai ⇒ 400. */
function validateRule(input: unknown): ScheduleRule {
  const r = scheduleRuleSchema.safeParse(input)
  if (!r.success) {
    throw new HttpError(
      400,
      'invalid_rule',
      r.error.issues.map((i) => i.message).join('; '),
    )
  }
  return r.data
}

export function createRulesService(deps: { repo: RulesRepository }) {
  const { repo } = deps

  return {
    async getEffective(pageId: string): Promise<EffectiveRule> {
      const eff = await repo.getEffectiveWithSource(pageId)
      if (!eff) throw new HttpError(404, 'not_found', 'Không tìm thấy trang')
      return eff
    },

    /** Không xếp lại các target đã có lịch: chỉ bài mới theo quy tắc mới. */
    async applyToTargets(
      targets: RuleTarget[],
      rule: unknown,
    ): Promise<{ applied: number }> {
      const valid = validateRule(rule)
      await repo.upsertMany(targets, valid)
      return { applied: targets.length }
    },

    async removeOwner(ownerType: string, ownerId: string): Promise<void> {
      if (ownerType === 'global') return repo.deleteGlobal()
      if (ownerType !== 'page' && ownerType !== 'group') {
        throw new HttpError(
          400,
          'invalid_input',
          'Loại chủ sở hữu không hợp lệ',
        )
      }
      await repo.deleteOwner(ownerType, ownerId)
    },

    async setGlobal(rule: unknown): Promise<ScheduleRule> {
      const valid = validateRule(rule)
      await repo.setGlobal(valid)
      return valid
    },
  }
}

export type RulesService = ReturnType<typeof createRulesService>
