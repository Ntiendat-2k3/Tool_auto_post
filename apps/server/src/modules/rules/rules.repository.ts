import { type ScheduleRule, scheduleRuleSchema } from '@tap/shared'
import { and, eq } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { pages, scheduleRules, settings } from '../../db/schema'
import { resolveEffective } from '../scheduling/resolve-effective'

export type RulesRepository = {
  /** Quy tắc hiệu lực của trang: trang → nhóm → mặc định chung (chỉ lấy bản đang bật). */
  getEffectiveRule(pageId: string): Promise<ScheduleRule | null>
}

export function createRulesRepository(
  db: ReturnType<typeof createDb>['db'],
): RulesRepository {
  async function ownerRule(ownerType: 'page' | 'group', ownerId: string) {
    const rows = await db
      .select({ rule: scheduleRules.rule })
      .from(scheduleRules)
      .where(
        and(
          eq(scheduleRules.ownerType, ownerType),
          eq(scheduleRules.ownerId, ownerId),
          eq(scheduleRules.enabled, true),
        ),
      )
    return rows[0]?.rule ?? null
  }

  async function globalRule() {
    const rows = await db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, 'default_rule'))
    const raw = rows[0]?.value
    if (!raw) return null
    try {
      const parsed = scheduleRuleSchema.safeParse(JSON.parse(raw))
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }

  return {
    async getEffectiveRule(pageId) {
      const page = await db
        .select({ groupId: pages.groupId })
        .from(pages)
        .where(eq(pages.id, pageId))
      if (!page[0]) return null
      const pageRule = await ownerRule('page', pageId)
      const groupId = page[0].groupId
      const groupRule = groupId ? await ownerRule('group', groupId) : null
      return resolveEffective<ScheduleRule | null>({
        page: pageRule,
        group: groupRule,
        global: await globalRule(),
      })
    },
  }
}
