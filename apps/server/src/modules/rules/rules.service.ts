import { type ScheduleRule, scheduleRuleSchema } from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import { nextRuleSlot } from '../scheduling/next-rule-slot'
import { loadPacing, type PacingSource } from '../scheduling/pacing'
import { ScheduleError } from '../scheduling/plan-schedule'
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
  /** Bài đang chờ của trang, dùng cho xem trước. */
  busyByPage?: (pageIds: string[]) => Promise<Record<string, Date[]>>
  pacing?: PacingSource
  now?: () => Date
  rng?: () => number
}) {
  const { repo } = deps

  const now = deps.now ?? (() => new Date())
  const rng = deps.rng ?? Math.random
  const DAY_MS = 24 * 3_600_000
  const MAX_PREVIEW = 20

  return {
    /**
     * Giờ đăng dự kiến trong `days` ngày tới nếu trang dùng `rule` (có thể chưa
     * lưu), tính tiếp sau các bài đang chờ của trang.
     */
    async preview(
      pageId: string,
      rule: unknown,
      days = 3,
    ): Promise<{ times: string[] }> {
      const valid = validateRule(rule)
      const t0 = now()
      const until = t0.getTime() + days * DAY_MS
      const busy = [...((await deps.busyByPage?.([pageId]))?.[pageId] ?? [])]
      const pacing = await loadPacing(deps.pacing, t0)
      let last = busy.length
        ? new Date(Math.max(...busy.map((d) => d.getTime())))
        : null
      const times: string[] = []
      while (times.length < MAX_PREVIEW) {
        let at: Date
        try {
          at = nextRuleSlot({
            rule: valid,
            now: t0,
            lastScheduled: last,
            busy,
            isFirst: last === null,
            pageId,
            pacing,
            rng,
          })
        } catch (e) {
          if (e instanceof ScheduleError) break
          throw e
        }
        if (at.getTime() > until) break
        times.push(at.toISOString())
        busy.push(at)
        last = at
      }
      return { times }
    },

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
      for (const type of ['page'] as const) {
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

    /** Quy tắc riêng của một trang (không xét kế thừa); null nếu chưa đặt. */
    async getOwn(
      ownerType: string,
      ownerId: string,
    ): Promise<{ rule: ScheduleRule | null }> {
      if (ownerType !== 'page') {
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
      if (ownerType !== 'page') {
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
