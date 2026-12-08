import { and, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import type { createDb } from '../db/client'
import { alerts, postTargets } from '../db/schema'
import type { DailyStats } from '../modules/telegram/notifier'

/** Cron 21:00 hằng ngày (múi giờ Asia/Ho_Chi_Minh). */
export const DAILY_SUMMARY_CRON = '0 21 * * *'

const VN_OFFSET_MS = 7 * 3_600_000
const DAY_MS = 24 * 3_600_000

/** 00:00 giờ Việt Nam của ngày chứa `now`, tính theo UTC. */
export function startOfVnDay(now: Date): Date {
  const vn = now.getTime() + VN_OFFSET_MS
  return new Date(Math.floor(vn / DAY_MS) * DAY_MS - VN_OFFSET_MS)
}

type Db = ReturnType<typeof createDb>['db']

export function createDailyStats(db: Db) {
  const count = async (where: ReturnType<typeof and>) => {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(postTargets)
      .where(where)
    return row?.n ?? 0
  }
  return async (now: Date): Promise<DailyStats> => {
    const from = startOfVnDay(now)
    const to = new Date(from.getTime() + DAY_MS)
    const dayOf = (col: AnyPgColumn) => and(gte(col, from), lt(col, to))
    const [openRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(alerts)
      .where(and(isNull(alerts.resolvedAt), eq(alerts.dismissed, false)))
    return {
      published: await count(
        and(
          eq(postTargets.status, 'published'),
          dayOf(postTargets.publishedAt),
        ),
      ),
      failed: await count(
        and(eq(postTargets.status, 'failed'), dayOf(postTargets.updatedAt)),
      ),
      missed: await count(
        and(eq(postTargets.status, 'missed'), dayOf(postTargets.updatedAt)),
      ),
      pendingNext24h: await count(
        and(
          inArray(postTargets.status, ['queued', 'scheduled_on_fb']),
          gte(postTargets.scheduledAt, now),
          lt(postTargets.scheduledAt, new Date(now.getTime() + DAY_MS)),
        ),
      ),
      openAlerts: openRow?.n ?? 0,
    }
  }
}

/** Gửi tóm tắt; notifier tự bỏ qua khi chưa nối bot hoặc đã tắt tóm tắt. */
export async function dailySummary(deps: {
  stats: (now: Date) => Promise<DailyStats>
  notifyDaily: (stats: DailyStats) => Promise<void>
  now: () => Date
}): Promise<void> {
  await deps.notifyDaily(await deps.stats(deps.now()))
}
