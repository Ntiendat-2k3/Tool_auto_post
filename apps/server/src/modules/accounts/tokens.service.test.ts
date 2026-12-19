import { describe, expect, it, vi } from 'vitest'
import type { PageRow } from '../pages/pages.repository'
import { createPagesService } from '../pages/pages.service'
import type { AccountsRepository } from './accounts.repository'
import type { TokenRow } from './choose-token'
import { createTokensService } from './tokens.service'

const cipher = {
  encrypt: (s: string) => `enc:${s}`,
  decrypt: (s: string) => s.replace(/^enc:/, ''),
}

const tok = (accountId: string, over: Partial<TokenRow> = {}): TokenRow => ({
  pageId: 'p1',
  accountId,
  accessToken: `enc:tok-${accountId}`,
  status: 'active',
  lastUsedAt: null,
  accountStatus: 'active',
  ...over,
})

function setup(
  opts: {
    tokens?: TokenRow[]
    pageToken?: string | null
    notify?: (text: string) => Promise<void>
    creds?: boolean
  } = {},
) {
  const tokens = opts.tokens ?? []
  const counters = { used: 0 }
  const page: PageRow = {
    id: 'p1',
    name: 'Trang 1',
    pictureUrl: null,
    accessToken: opts.pageToken ?? null,
    status: 'active',
    publishMode: 'tool',
  }
  const repo = {
    tokensOfPage: async () => tokens.map((t) => ({ ...t })),
    markUsed: async (_p: string, a: string, at: Date) => {
      counters.used++
      const t = tokens.find((x) => x.accountId === a)
      if (t) t.lastUsedAt = at
    },
    markInvalid: async (_p: string, a: string) => {
      const t = tokens.find((x) => x.accountId === a)
      if (t) t.status = 'invalid'
    },
    getAccount: async (id: string) => ({
      id,
      name: id === 'a' ? 'An' : id,
      userToken: null,
      status: 'active' as const,
    }),
  } as unknown as AccountsRepository
  const pagesRepo = {
    get: async () => page,
    setStatus: async (_id: string, s: PageRow['status']) => {
      page.status = s
    },
  }
  let clock = 1000
  const svc = createTokensService({
    repo,
    pages: pagesRepo,
    cipher,
    graph: {
      get: async () => ({ data: { is_valid: false } }),
    } as never,
    settings: {
      getAppCredentials: async () =>
        opts.creds ? { appId: 'a', appSecret: 's' } : null,
    },
    notify: opts.notify,
    now: () => new Date(clock++),
    rng: () => 0,
  })
  return { svc, counters, pagesRepo }
}

describe('tokens service', () => {
  it('trang chưa có page_tokens dùng token cũ của trang', async () => {
    const { svc } = setup({ pageToken: 'enc:old' })
    expect(await svc.pickToken('p1')).toEqual({ token: 'old', accountId: null })
  })

  it('xoay vòng: đánh dấu dùng xong thì lần sau chọn token khác', async () => {
    const { svc } = setup({ tokens: [tok('a'), tok('b')] })
    const first = await svc.pickToken('p1')
    await svc.markUsed('p1', first.accountId)
    expect((await svc.pickToken('p1')).accountId).not.toBe(first.accountId)
  })

  it('getPageToken của trang không đổi vòng xoay', async () => {
    const { svc, counters, pagesRepo } = setup({ tokens: [tok('a'), tok('b')] })
    const pages = createPagesService({
      repo: pagesRepo as never,
      rules: {} as never,
      graph: {} as never,
      cipher,
      settings: {} as never,
      tokens: svc,
    })
    await pages.getPageToken('p1')
    await pages.getPageToken('p1')
    expect(counters.used).toBe(0)
  })

  it('tài khoản disabled là token duy nhất ⇒ token_missing', async () => {
    const { svc } = setup({ tokens: [tok('a', { accountStatus: 'disabled' })] })
    await expect(svc.pickToken('p1')).rejects.toMatchObject({
      code: 'token_missing',
    })
  })

  it('kiểm tra trang thấy token hỏng ⇒ cũng gửi Telegram', async () => {
    const notify = vi.fn(async () => {})
    const { svc } = setup({ tokens: [tok('a')], notify, creds: true })
    await svc.checkPage('p1')
    expect(notify).toHaveBeenCalledWith(
      'Tài khoản An mất quyền đăng trang Trang 1',
    )
  })

  it('markInvalid gửi Telegram tên tài khoản và trang', async () => {
    const notify = vi.fn(async () => {})
    const { svc } = setup({ tokens: [tok('a')], notify })
    await svc.markInvalid('p1', 'a', 'OAuth 190')
    expect(notify).toHaveBeenCalledWith(
      'Tài khoản An mất quyền đăng trang Trang 1',
    )
  })
})
