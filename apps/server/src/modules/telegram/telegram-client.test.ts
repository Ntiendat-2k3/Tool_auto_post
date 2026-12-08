import { describe, expect, it, vi } from 'vitest'
import { createTelegramClient } from './telegram-client'

const ok = (result: unknown) =>
  new Response(JSON.stringify({ ok: true, result }), { status: 200 })

describe('telegram-client', () => {
  it('send escape <>& trong nội dung', async () => {
    const fetchFake = vi.fn(async () => ok({}))
    const client = createTelegramClient({
      fetch: fetchFake as unknown as typeof fetch,
      token: 'tok',
    })
    await client.send('42', 'a<b & c>d')
    const [url, init] = fetchFake.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ]
    expect(url).toBe('https://api.telegram.org/bottok/sendMessage')
    expect(JSON.parse(String(init.body))).toMatchObject({
      chat_id: '42',
      text: 'a&lt;b &amp; c&gt;d',
      parse_mode: 'HTML',
    })
  })

  it('getUpdates trả 2 chat với chatId và title', async () => {
    const fetchFake = vi.fn(async () =>
      ok([
        { message: { chat: { id: 1, title: 'Nhóm A' } } },
        { message: { chat: { id: 2, first_name: 'Nam', last_name: 'Lê' } } },
        { message: { chat: { id: 1, title: 'Nhóm A' } } },
      ]),
    )
    const client = createTelegramClient({
      fetch: fetchFake as unknown as typeof fetch,
      token: 'tok',
    })
    expect(await client.getUpdates()).toEqual([
      { chatId: '1', title: 'Nhóm A' },
      { chatId: '2', title: 'Nam Lê' },
    ])
  })
})
