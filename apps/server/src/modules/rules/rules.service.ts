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

export function createRulesService(deps: {
  repo: RulesRepository
  /** Trả về các id (trong danh sách) đang tồn tại, theo loại chủ sở hữu. */
  existingOwnerIds(type: RuleOwnerType, ids: string[]): Promise<string[]>
}) {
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
      const unknown: string[] = []
      for (const type of ['page', 'group'] as const) {
        const ids = [
          ...new Set(targets.filter((t) => t.type === type).map((t) => t.id)),
        ]
        if (ids.length === 0) continue
        const found = new Set(await deps.existingOwnerIds(type, ids))
        unknown.push(
          ...ids.filter((i) => !found.has(i)).map((i) => `${type}:${i}`),
        )
      }
      if (unknown.length > 0) {
        throw new HttpError(
          400,
          'not_found',
          `Không tìm thấy: ${unknown.join(', ')}`,
        )
      }
      await repo.upsertMany(targets, valid)
      return { applied: targets.length }
    },

    /** Quy tắc riêng của một trang/nhóm (không xét kế thừa); null nếu chưa đặt. */
    async getOwn(
      ownerType: string,
      ownerId: string,
    ): Promise<{ rule: ScheduleRule | null }> {
      if (ownerType !== 'page' && ownerType !== 'group') {
        throw new HttpError(
          400,
          'invalid_input',
          'Loại chủ sở hữu không hợp lệ',
        )
      }
      return { rule: await repo.getOwnerRule(ownerType, ownerId) }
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

    async getGlobal(): Promise<{ rule: ScheduleRule | null }> {
      return { rule: await repo.getGlobal() }
    },

    async setGlobal(rule: unknown): Promise<ScheduleRule> {
      const valid = validateRule(rule)
      await repo.setGlobal(valid)
      return valid
    },
  }
}

export type RulesService = ReturnType<typeof createRulesService>
