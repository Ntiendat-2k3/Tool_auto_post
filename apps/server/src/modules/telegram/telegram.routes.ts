import { Hono } from 'hono'
import { HttpError } from '../../lib/http-error'
import type { TelegramConfig } from './notifier'
import type { TelegramClient } from './telegram-client'

export function telegramRoutes(deps: {
  settings: { getTelegramConfig(): Promise<TelegramConfig | null> }
  client: (token: string) => TelegramClient
}) {
  return new Hono()
    .post('/detect-chat', async (c) => {
      const body = (await c.req.json().catch(() => null)) as {
        botToken?: unknown
      } | null
      const token =
        typeof body?.botToken === 'string' ? body.botToken.trim() : ''
      if (!token) throw new HttpError(400, 'invalid_input', 'Thiếu Bot Token')
      try {
        return c.json(await deps.client(token).getUpdates())
      } catch (err) {
        throw new HttpError(
          502,
          'telegram_error',
          err instanceof Error ? err.message : 'Không gọi được Telegram',
        )
      }
    })
    .post('/test', async (c) => {
      const cfg = await deps.settings.getTelegramConfig()
      if (!cfg)
        throw new HttpError(
          400,
          'telegram_not_configured',
          'Chưa nhập Bot Token và Chat ID',
        )
      try {
        await deps
          .client(cfg.token)
          .send(cfg.chatId, 'Tool đã nối Telegram thành công')
      } catch (err) {
        throw new HttpError(
          502,
          'telegram_error',
          err instanceof Error ? err.message : 'Không gửi được tin',
        )
      }
      return c.body(null, 204)
    })
}
