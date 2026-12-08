import type { AlertFinding, AlertsRepository } from './alerts.repository'
import type { CheckDef } from './checks/types'

/**
 * Chạy các mục kiểm tra và đồng bộ bảng cảnh báo:
 * finding mới ⇒ thêm; đã có ⇒ tăng `count`; mục đang mở mà không còn ⇒ đóng.
 * Chỉ đóng cảnh báo thuộc mã của mục kiểm tra đã chạy thành công (mục lỗi giữ nguyên,
 * cảnh báo do sự kiện như `fb_publish_unconfirmed` cũng không bị đụng tới).
 * Trả về các finding MỚI (để gửi Telegram).
 */
export async function runChecks(
  checks: CheckDef[],
  repo: AlertsRepository,
  now: Date,
  log: (msg: string) => void = () => {},
): Promise<AlertFinding[]> {
  const found: AlertFinding[] = []
  const okCodes: string[] = []
  for (const c of checks) {
    try {
      found.push(...(await c.run()))
      okCodes.push(c.code)
    } catch (err) {
      log(
        `mục kiểm tra ${c.code} lỗi: ${err instanceof Error ? err.message : err}`,
      )
    }
  }

  const created: AlertFinding[] = []
  for (const f of found) {
    if (await repo.upsert(f, now)) created.push(f)
  }

  const seen = new Set(found.map((f) => `${f.code}\u0000${f.scope}`))
  const stale = (await repo.listUnresolved(okCodes)).filter(
    (a) => !seen.has(`${a.code}\u0000${a.scope}`),
  )
  await repo.resolve(
    stale.map((a) => a.id),
    now,
  )
  return created
}
