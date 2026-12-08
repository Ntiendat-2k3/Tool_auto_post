import type { AlertDto } from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import type {
  AlertFinding,
  AlertState,
  AlertsRepository,
} from './alerts.repository'
import type { CheckDef } from './checks/types'
import { runChecks } from './run-checks'

export function createAlertsService(deps: {
  repo: AlertsRepository
  checks: () => CheckDef[]
  now?: () => Date
  log?: (msg: string) => void
  /** Gọi một lần cho mỗi lượt chạy thật, bất kể ai kích hoạt (cron hay bấm tay). */
  notifyAlerts?: (created: AlertFinding[]) => Promise<void>
}) {
  const now = deps.now ?? (() => new Date())
  // Lượt chạy đang diễn ra: gọi chồng (cron + bấm tay) dùng chung một lượt,
  // tránh đóng rồi mở lại cùng cảnh báo và báo "mới" hai lần.
  let inFlight: Promise<AlertFinding[]> | null = null
  return {
    list(state: AlertState): Promise<AlertDto[]> {
      return deps.repo.list(state)
    },
    async dismiss(id: string): Promise<void> {
      if (!(await deps.repo.dismiss(id)))
        throw new HttpError(404, 'not_found', 'Không tìm thấy cảnh báo')
    },
    /** Chạy kiểm tra ngay; trả về các cảnh báo mới. */
    run(): Promise<AlertFinding[]> {
      if (!inFlight) {
        inFlight = (async () => {
          const created = await runChecks(
            deps.checks(),
            deps.repo,
            now(),
            deps.log,
          )
          try {
            await deps.notifyAlerts?.(created)
          } catch (err) {
            deps.log?.(
              `báo cảnh báo lỗi: ${err instanceof Error ? err.message : err}`,
            )
          }
          return created
        })().finally(() => {
          inFlight = null
        })
      }
      return inFlight
    },
  }
}

export type AlertsService = ReturnType<typeof createAlertsService>
