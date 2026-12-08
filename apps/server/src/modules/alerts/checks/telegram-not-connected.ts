import type { Check } from './types'

export const TELEGRAM_NOT_CONNECTED = 'telegram_not_connected'

export const telegramNotConnected: Check = async (ctx) => {
  const s = await ctx.settings.get()
  if (s.hasTelegramBot && s.telegramChatId) return []
  return [
    {
      code: TELEGRAM_NOT_CONNECTED,
      scope: '',
      severity: 'minor',
      message: 'Chưa nối Telegram nên sẽ không nhận được thông báo',
      fixHint: 'Nhập Bot Token và Chat ID trong Cài đặt',
      fixPath: '/settings',
    },
  ]
}
