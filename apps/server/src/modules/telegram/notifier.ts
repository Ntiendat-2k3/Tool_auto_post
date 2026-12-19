import type { AlertFinding } from '../alerts/alerts.repository'
import type { RaiseAlert } from '../alerts/raise-alert'
import type { TelegramClient } from './telegram-client'

export const TELEGRAM_SEND_FAILED = 'telegram_send_failed'
/** Lỗi gửi Telegram chỉ ghi cảnh báo một lần mỗi khoảng này. */
const SEND_FAILED_COOLDOWN_MS = 60 * 60_000

export type TelegramConfig = {
  token: string
  chatId: string
  dailySummary: boolean
}

export type DailyStats = {
  published: number
  failed: number
  missed: number
  pendingNext24h: number
  openAlerts: number
}

export type Notifier = {
  notifyFailed(target: {
    id: string
    pageId: string
    message: string
  }): Promise<void>
  notifyAlerts(findings: AlertFinding[]): Promise<void>
  notifyDaily(stats: DailyStats): Promise<void>
  /** Gửi một tin văn bản bất kỳ (vd token mất quyền). */
  notifyText(text: string): Promise<void>
}

export function createNotifier(deps: {
  settings: { getTelegramConfig(): Promise<TelegramConfig | null> }
  /** Dựng client theo token đã giải mã. */
  client: (token: string) => TelegramClient
  alerts: {
    raise: RaiseAlert
    /** Lần ghi gần nhất của cảnh báo đang mở theo mã, null nếu không có. */
    lastSeen(code: string): Promise<Date | null>
    /** Đóng cảnh báo đang mở theo mã (gửi lại được thì hết lỗi). */
    resolve(code: string): Promise<void>
  }
  /** Tên trang để hiện trong tin; lỗi/không có thì dùng id. */
  pageName?: (pageId: string) => Promise<string | null>
  now?: () => Date
  log: (msg: string) => void
}): Notifier {
  const now = deps.now ?? (() => new Date())

  async function recordSendFailure(err: unknown) {
    const last = await deps.alerts.lastSeen(TELEGRAM_SEND_FAILED)
    if (last && now().getTime() - last.getTime() < SEND_FAILED_COOLDOWN_MS)
      return
    await deps.alerts.raise({
      code: TELEGRAM_SEND_FAILED,
      severity: 'minor',
      message: `Không gửi được tin Telegram: ${err instanceof Error ? err.message : String(err)}`,
      fixHint: 'Kiểm tra Bot Token và Chat ID trong Cài đặt',
      fixPath: '/settings',
    })
  }

  /** Không bao giờ ném lỗi ra ngoài. */
  async function send(text: string, opts?: { dailyOnly?: boolean }) {
    try {
      const cfg = await deps.settings.getTelegramConfig()
      if (!cfg) return
      if (opts?.dailyOnly && !cfg.dailySummary) return
      try {
        await deps.client(cfg.token).send(cfg.chatId, text)
        if (await deps.alerts.lastSeen(TELEGRAM_SEND_FAILED))
          await deps.alerts.resolve(TELEGRAM_SEND_FAILED)
      } catch (err) {
        deps.log(
          `gửi Telegram lỗi: ${err instanceof Error ? err.message : err}`,
        )
        await recordSendFailure(err)
      }
    } catch (err) {
      deps.log(
        `thông báo Telegram lỗi: ${err instanceof Error ? err.message : err}`,
      )
    }
  }

  return {
    async notifyFailed(t) {
      let name = t.pageId
      try {
        name = (await deps.pageName?.(t.pageId)) || t.pageId
      } catch {}
      await send(`Đăng bài thất bại (trang ${name}): ${t.message}`)
    },
    async notifyAlerts(findings) {
      for (const f of findings) {
        if (f.severity === 'minor') continue
        await send(`[${f.severity}] ${f.message}\n${f.fixHint}`)
      }
    },
    notifyText: (text) => send(text),
    notifyDaily: (s) =>
      send(
        [
          'Tóm tắt hôm nay',
          `Đã đăng: ${s.published}`,
          `Lỗi: ${s.failed}`,
          `Bỏ lỡ: ${s.missed}`,
          `Chờ đăng trong 24 giờ tới: ${s.pendingNext24h}`,
          `Cảnh báo đang mở: ${s.openAlerts}`,
        ].join('\n'),
        { dailyOnly: true },
      ),
  }
}
