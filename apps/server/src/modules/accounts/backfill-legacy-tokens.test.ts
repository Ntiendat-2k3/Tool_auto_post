import { describe, expect, it } from 'vitest'
import type { AccountsRepository } from './accounts.repository'
import { backfillLegacyTokens } from './backfill-legacy-tokens'

describe('backfillLegacyTokens', () => {
  it('chuyển token cũ sang page_tokens, giữ nguyên chuỗi đã mã hoá', async () => {
    const accounts: { id: string; name: string; userToken: string | null }[] =
      []
    const tokens: { pageId: string; accountId: string; accessToken: string }[] =
      []
    const repo = {
      pagesWithoutTokens: async () => ['p1'],
      upsertAccount: async (a: (typeof accounts)[number]) => {
        accounts.push(a)
      },
      upsertPageToken: async (t: (typeof tokens)[number]) => {
        tokens.push(t)
      },
      markInvalid: async () => {},
      getAccount: async () => null,
      clearMigratedLegacyTokens: async () => {},
    } as unknown as AccountsRepository
    const res = await backfillLegacyTokens({
      repo,
      pages: {
        get: async () =>
          ({ id: 'p1', name: 'P', accessToken: 'enc:old' }) as never,
      },
      graph: {
        get: async () => ({ data: { is_valid: true, user_id: 'u1' } }),
      } as never,
      cipher: { decrypt: (s: string) => s.replace(/^enc:/, '') },
      settings: {
        getAppCredentials: async () => ({ appId: 'a', appSecret: 's' }),
      },
      log: () => {},
    })
    expect(res).toEqual({ moved: 1, invalid: 0, skipped: 0 })
    expect(accounts).toEqual([{ id: 'u1', name: 'u1', userToken: null }])
    expect(tokens).toEqual([
      { pageId: 'p1', accountId: 'u1', accessToken: 'enc:old' },
    ])
  })
})
