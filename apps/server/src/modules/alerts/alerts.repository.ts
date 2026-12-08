import type { AlertDto, AlertSeverity } from '@tap/shared'
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { alerts, pages, postTargets } from '../../db/schema'

export type AlertFinding = {
  code: string
  /** Rỗng nếu cảnh báo không gắn với đối tượng cụ thể. */
  scope: string
  severity: AlertSeverity
  message: string
  fixHint: string
  fixPath: string
}

export type AlertState = 'open' | 'history'

export type AlertsRepository = {
  /** Thêm cảnh báo mới, hoặc tăng `count` + cập nhật `last_seen` nếu đang mở. true = mới. */
  upsert(f: AlertFinding, now: Date): Promise<boolean>
  /** Các cảnh báo chưa đóng (kể cả đã ẩn) thuộc những mã này. */
  listUnresolved(
    codes: string[],
  ): Promise<{ id: string; code: string; scope: string }[]>
  /** Chỉ đóng dòng còn mở và chưa được lượt chạy khác ghi lại (`last_seen` < `now`). */
  resolve(ids: string[], now: Date): Promise<void>
  /** Đóng mọi cảnh báo đang mở theo mã. */
  resolveByCode(code: string, now: Date): Promise<void>
  /** `last_seen` của cảnh báo đang mở theo mã (null nếu không có). */
  lastSeenOpen(code: string): Promise<Date | null>
  list(state: AlertState): Promise<AlertDto[]>
  dismiss(id: string): Promise<boolean>
}

const HISTORY_LIMIT = 200

export function createAlertsRepository(
  db: ReturnType<typeof createDb>['db'],
): AlertsRepository {
  return {
    async upsert(f, now) {
      const [row] = await db
        .insert(alerts)
        .values({
          code: f.code,
          scope: f.scope,
          severity: f.severity,
          message: f.message,
          fixHint: f.fixHint,
          fixPath: f.fixPath,
          firstSeen: now,
          lastSeen: now,
        })
        .onConflictDoUpdate({
          target: [alerts.code, alerts.scope],
          targetWhere: sql`${alerts.resolvedAt} is null`,
          set: {
            lastSeen: now,
            count: sql`${alerts.count} + 1`,
            severity: f.severity,
            message: f.message,
          },
        })
        // xmax = 0 chỉ với dòng vừa được chèn (không phải dòng bị cập nhật).
        .returning({ inserted: sql<boolean>`(xmax = 0)` })
      return row?.inserted ?? false
    },

    async listUnresolved(codes) {
      if (codes.length === 0) return []
      return db
        .select({ id: alerts.id, code: alerts.code, scope: alerts.scope })
        .from(alerts)
        .where(and(inArray(alerts.code, codes), isNull(alerts.resolvedAt)))
    },

    async resolve(ids, now) {
      if (ids.length === 0) return
      await db
        .update(alerts)
        .set({ resolvedAt: now })
        .where(
          and(
            inArray(alerts.id, ids),
            isNull(alerts.resolvedAt),
            lt(alerts.lastSeen, now),
          ),
        )
    },

    async resolveByCode(code, now) {
      await db
        .update(alerts)
        .set({ resolvedAt: now })
        .where(and(eq(alerts.code, code), isNull(alerts.resolvedAt)))
    },

    async lastSeenOpen(code) {
      const [row] = await db
        .select({ lastSeen: alerts.lastSeen })
        .from(alerts)
        .where(and(eq(alerts.code, code), isNull(alerts.resolvedAt)))
        .orderBy(desc(alerts.lastSeen))
        .limit(1)
      return row?.lastSeen ?? null
    },

    async list(state) {
      const rows = await db
        .select()
        .from(alerts)
        .where(
          state === 'open'
            ? and(isNull(alerts.resolvedAt), eq(alerts.dismissed, false))
            : or(isNotNull(alerts.resolvedAt), eq(alerts.dismissed, true)),
        )
        .orderBy(desc(alerts.lastSeen))
        .limit(state === 'open' ? 500 : HISTORY_LIMIT)
      return rows.map((r) => ({
        id: r.id,
        code: r.code,
        severity: r.severity,
        message: r.message,
        fixHint: r.fixHint ?? '',
        fixPath: r.fixPath ?? '',
        firstSeen: r.firstSeen.toISOString(),
        lastSeen: r.lastSeen.toISOString(),
        count: r.count,
        dismissed: r.dismissed,
      }))
    },

    async dismiss(id) {
      // id không phải UUID: Postgres báo lỗi kiểu; coi như không tìm thấy (404).
      if (!UUID.test(id)) return false
      const rows = await db
        .update(alerts)
        .set({ dismissed: true })
        .where(eq(alerts.id, id))
        .returning({ id: alerts.id })
      return rows.length > 0
    },
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Truy vấn dữ liệu cho các mục kiểm tra. */
export type CheckQueries = {
  tokenInvalidPages(): Promise<{ id: string; name: string }[]>
  /** Trang đang bật có target `draft`. */
  pagesWithDrafts(): Promise<{ id: string; name: string }[]>
  failedSince(since: Date): Promise<number>
}

export function createCheckQueries(
  db: ReturnType<typeof createDb>['db'],
): CheckQueries {
  return {
    tokenInvalidPages: () =>
      db
        .select({ id: pages.id, name: pages.name })
        .from(pages)
        .where(eq(pages.status, 'token_invalid')),
    pagesWithDrafts: () =>
      db
        .selectDistinct({ id: pages.id, name: pages.name })
        .from(postTargets)
        .innerJoin(pages, eq(pages.id, postTargets.pageId))
        .where(
          and(eq(postTargets.status, 'draft'), eq(pages.status, 'active')),
        ),
    async failedSince(since) {
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(postTargets)
        .where(
          and(
            eq(postTargets.status, 'failed'),
            gte(postTargets.updatedAt, since),
          ),
        )
      return row?.n ?? 0
    },
  }
}
