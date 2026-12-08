import { DISK_LOW, diskLow } from './disk-low'
import { INBOX_MISSING, inboxMissing } from './inbox-missing'
import { NO_RULE_WITH_PENDING, noRuleWithPending } from './no-rule-with-pending'
import { RECENT_FAILURES, recentFailures } from './recent-failures'
import {
  TELEGRAM_NOT_CONNECTED,
  telegramNotConnected,
} from './telegram-not-connected'
import { TOKEN_INVALID, tokenInvalid } from './token-invalid'
import type { Check, CheckContext, CheckDef } from './types'

const ALL: [string, Check][] = [
  [TOKEN_INVALID, tokenInvalid],
  [NO_RULE_WITH_PENDING, noRuleWithPending],
  [RECENT_FAILURES, recentFailures],
  [DISK_LOW, diskLow],
  [INBOX_MISSING, inboxMissing],
  [TELEGRAM_NOT_CONNECTED, telegramNotConnected],
]

/** `fb_publish_unconfirmed` không nằm ở đây: do Task 7 ghi theo sự kiện. */
export function buildChecks(ctx: CheckContext): CheckDef[] {
  return ALL.map(([code, check]) => ({ code, run: () => check(ctx) }))
}
