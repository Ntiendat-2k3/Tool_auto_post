import type { AlertSeverity } from '@tap/shared'
import type { AlertsRepository } from './alerts.repository'

export type RaiseAlert = (a: {
  code: string
  scope?: string
  severity: AlertSeverity
  message: string
  fixHint?: string
  fixPath?: string
}) => Promise<void>

/**
 * Cảnh báo do sự kiện (không do kiểm tra định kỳ): ghi qua cùng kho với `runChecks`.
 * Loại này không tự đóng, chỉ đóng khi người dùng bấm ẩn.
 */
export function createRaiseAlert(
  repo: Pick<AlertsRepository, 'upsert'>,
  now: () => Date = () => new Date(),
): RaiseAlert {
  return async (a) => {
    await repo.upsert(
      {
        code: a.code,
        scope: a.scope ?? '',
        severity: a.severity,
        message: a.message,
        fixHint: a.fixHint ?? '',
        fixPath: a.fixPath ?? '',
      },
      now(),
    )
  }
}
