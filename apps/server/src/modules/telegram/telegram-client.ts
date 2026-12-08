export type TelegramChat = { chatId: string; title: string }

export type TelegramClient = {
  getUpdates(): Promise<TelegramChat[]>
  send(chatId: string, text: string): Promise<void>
}

const TIMEOUT_MS = 10_000

/** Escape ký tự đặc biệt của parse_mode HTML. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

type TgResponse<T> = {
  ok: boolean
  result?: T
  description?: string
}

type TgUpdate = {
  message?: { chat: TgChat }
  channel_post?: { chat: TgChat }
  my_chat_member?: { chat: TgChat }
}
type TgChat = {
  id: number
  title?: string
  username?: string
  first_name?: string
  last_name?: string
}

function chatTitle(c: TgChat): string {
  return (
    c.title ??
    ([c.first_name, c.last_name].filter(Boolean).join(' ') ||
      c.username ||
      String(c.id))
  )
}

export function createTelegramClient(deps: {
  fetch: typeof fetch
  token: string
}): TelegramClient {
  const base = `https://api.telegram.org/bot${deps.token}`

  async function call<T>(method: string, body?: unknown): Promise<T> {
    const res = await deps.fetch(`${base}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const json = (await res.json().catch(() => null)) as TgResponse<T> | null
    if (!res.ok || !json?.ok) {
      throw new Error(
        `Telegram ${method} lỗi ${res.status}: ${json?.description ?? 'không rõ'}`,
      )
    }
    return json.result as T
  }

  return {
    async getUpdates() {
      const updates = await call<TgUpdate[]>('getUpdates')
      const chats = new Map<string, string>()
      for (const u of updates) {
        const chat = (u.message ?? u.channel_post ?? u.my_chat_member)?.chat
        if (chat) chats.set(String(chat.id), chatTitle(chat))
      }
      return [...chats].map(([chatId, title]) => ({ chatId, title }))
    },
    async send(chatId, text) {
      await call('sendMessage', {
        chat_id: chatId,
        text: escapeHtml(text),
        parse_mode: 'HTML',
      })
    },
  }
}
