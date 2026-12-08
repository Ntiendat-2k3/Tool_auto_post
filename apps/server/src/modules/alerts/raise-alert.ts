import type { AlertSeverity } from '@tap/shared'
import { sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { alerts } from '../../db/schema'

export type RaiseAlert = (a: {
  code: string
  scope?: string
  severity: AlertSeverity
  message: string
  fixHint?: string
  fixPath?: string
}) => Promise<void>

/**
 * Tạo cảnh báo; nếu đã có cảnh báo đang mở cùng (code, scope) thì chỉ tăng
 * `count` và cập nhật `last_seen`. Task 10 sẽ dựng module cảnh báo quanh hàm này.
 */
export function createRaiseAlert(
  db: ReturnType<typeof createDb>['db'],
): RaiseAlert {
  return async (a) => {
    const now = new Date()
    await db
      .insert(alerts)
      .values({
        code: a.code,
        scope: a.scope ?? '',
        severity: a.severity,
        message: a.message,
        fixHint: a.fixHint ?? null,
        fixPath: a.fixPath ?? null,
        firstSeen: now,
        lastSeen: now,
      })
      .onConflictDoUpdate({
        target: [alerts.code, alerts.scope],
        targetWhere: sql`${alerts.resolvedAt} is null`,
        set: {
          lastSeen: now,
          count: sql`${alerts.count} + 1`,
          message: a.message,
        },
      })
  }
}
