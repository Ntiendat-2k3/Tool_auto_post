import type { AlertFinding } from '../modules/alerts/alerts.repository'

/** Cron mỗi 10 phút. */
export const ALERTS_CHECK_CRON = '*/10 * * * *'

/** Chạy một lượt kiểm tra; trả về cảnh báo mới (Task 11 dùng để gửi Telegram). */
export async function alertsCheck(deps: {
  run: () => Promise<AlertFinding[]>
  log: (msg: string) => void
}): Promise<AlertFinding[]> {
  const created = await deps.run()
  if (created.length > 0) deps.log(`${created.length} cảnh báo mới`)
  return created
}
