import { type ScheduleRule, scheduleRuleSchema } from '@tap/shared'
import { and, eq, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { pages, scheduleRules, settings } from '../../db/schema'
import { resolveEffective } from '../scheduling/resolve-effective'

export type RuleOwnerType = 'page' | 'group'
export type RuleSource = 'page' | 'group' | 'global'
export type EffectiveRule = {
  rule: ScheduleRule | null
  source: RuleSource | null
}

export type RulesRepository = {
  /** Quy tắc hiệu lực của trang: trang → nhóm → mặc định chung (chỉ lấy bản đang bật). */
  getEffectiveRule(pageId: string): Promise<ScheduleRule | null>
  /** Như getEffectiveRule nhưng kèm cấp đã cung cấp quy tắc. null nếu trang không tồn tại. */
  getEffectiveWithSource(pageId: string): Promise<EffectiveRule | null>
  /** Quy tắc riêng của một trang/nhóm (không xét enabled). */
  getOwnerRule(
    ownerType: RuleOwnerType,
    ownerId: string,
  ): Promise<ScheduleRule | null>
  /** Quy tắc riêng của mọi trang, theo pageId. */
  listPageRules(): Promise<Record<string, ScheduleRule>>
  /** Áp một quy tắc cho nhiều trang/nhóm trong một transaction. */
  upsertMany(
    targets: { type: RuleOwnerType; id: string }[],
    rule: ScheduleRule,
  ): Promise<void>
  deleteOwner(ownerType: RuleOwnerType, ownerId: string): Promise<void>
  /** Quy tắc mặc định chung; null nếu chưa đặt. */
  getGlobal(): Promise<ScheduleRule | null>
  setGlobal(rule: ScheduleRule): Promise<void>
  deleteGlobal(): Promise<void>
}

const GLOBAL_KEY = 'default_rule'

export function createRulesRepository(
  db: ReturnType<typeof createDb>['db'],
): RulesRepository {
  async function ownerRule(ownerType: RuleOwnerType, ownerId: string) {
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
      .where(eq(settings.key, GLOBAL_KEY))
    const raw = rows[0]?.value
    if (!raw) return null
    try {
      const parsed = scheduleRuleSchema.safeParse(JSON.parse(raw))
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }

  async function effectiveWithSource(
    pageId: string,
  ): Promise<EffectiveRule | null> {
    const page = await db
      .select({ groupId: pages.groupId })
      .from(pages)
      .where(eq(pages.id, pageId))
    if (!page[0]) return null
    const pageRule = await ownerRule('page', pageId)
    const groupId = page[0].groupId
    const groupRule = groupId ? await ownerRule('group', groupId) : null
    const global = await globalRule()
    const rule = resolveEffective<ScheduleRule | null>({
      page: pageRule,
      group: groupRule,
      global,
    })
    const source: RuleSource | null = !rule
      ? null
      : pageRule
        ? 'page'
        : groupRule
          ? 'group'
          : 'global'
    return { rule, source }
  }

  return {
    async getEffectiveRule(pageId) {
      return (await effectiveWithSource(pageId))?.rule ?? null
    },
    getEffectiveWithSource: effectiveWithSource,
    async getOwnerRule(ownerType, ownerId) {
      const rows = await db
        .select({ rule: scheduleRules.rule })
        .from(scheduleRules)
        .where(
          and(
            eq(scheduleRules.ownerType, ownerType),
            eq(scheduleRules.ownerId, ownerId),
          ),
        )
      return rows[0]?.rule ?? null
    },
    async listPageRules() {
      const rows = await db
        .select({ id: scheduleRules.ownerId, rule: scheduleRules.rule })
        .from(scheduleRules)
        .where(eq(scheduleRules.ownerType, 'page'))
      return Object.fromEntries(rows.map((r) => [r.id, r.rule]))
    },
    async upsertMany(targets, rule) {
      if (targets.length === 0) return
      const now = new Date()
      await db.transaction(async (tx) => {
        for (const t of targets) {
          await tx
            .insert(scheduleRules)
            .values({
              ownerType: t.type,
              ownerId: t.id,
              rule,
              enabled: true,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: [scheduleRules.ownerType, scheduleRules.ownerId],
              set: { rule, enabled: true, updatedAt: now },
            })
        }
      })
    },
    async deleteOwner(ownerType, ownerId) {
      await db
        .delete(scheduleRules)
        .where(
          and(
            eq(scheduleRules.ownerType, ownerType),
            eq(scheduleRules.ownerId, ownerId),
          ),
        )
    },
    getGlobal: globalRule,
    async setGlobal(rule) {
      await db
        .insert(settings)
        .values({ key: GLOBAL_KEY, value: JSON.stringify(rule) })
        .onConflictDoUpdate({
          target: settings.key,
          set: { value: sql`excluded.value` },
        })
    },
    async deleteGlobal() {
      await db.delete(settings).where(eq(settings.key, GLOBAL_KEY))
    },
  }
}
