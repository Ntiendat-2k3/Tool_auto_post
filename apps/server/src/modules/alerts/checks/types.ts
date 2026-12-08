import type { ScheduleRule } from '@tap/shared'
import type { AlertFinding, CheckQueries } from '../alerts.repository'

export type CheckContext = {
  now: Date
  queries: CheckQueries
  rules: { getEffectiveRule(pageId: string): Promise<ScheduleRule | null> }
  settings: {
    get(): Promise<{
      inboxDir: string
      hasTelegramBot: boolean
      telegramChatId?: string
    }>
  }
  /** Thư mục chứa dữ liệu (ổ cần kiểm tra dung lượng). */
  dataDir: string
  /** `fs.statfs`; tiêm vào để test. */
  statfs(path: string): Promise<{ bavail: number; bsize: number }>
  dirExists(path: string): Promise<boolean>
}

export type Check = (ctx: CheckContext) => Promise<AlertFinding[]>

/** Mục kiểm tra kèm mã cảnh báo nó phụ trách (chỉ những mã này mới được tự đóng). */
export type CheckDef = { code: string; run: () => Promise<AlertFinding[]> }
