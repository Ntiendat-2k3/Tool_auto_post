import { describe, expect, it } from 'vitest'
import type { PageRow } from '../pages/pages.repository'
import type { AccountsRepository } from './accounts.repository'
import { createAccountsService } from './accounts.service'
import type { TokenRow } from './choose-token'

const cipher = {
  encrypt: (s: string) => `enc:${s}`,
  decrypt: (s: string) => s.replace(/^enc:/, ''),
}

const acc = (id: string, tasks: string[]) => ({
  id,
  name: `Trang ${id}`,
  access_token: `tok-${id}`,
  tasks,
  picture: { data: { url: `http://img/${id}` } },
})

function setup(
  opts: {
    pagesInTool?: string[]
    me?: { id: string; name: string }
    accounts?: ReturnType<typeof acc>[]
    tokens?: [string, string][]
  } = {},
) {
  const accounts = new Map<
    string,
    { id: string; name: string; userToken: string | null; status: string }
  >()
  const tokens = new Map<string, TokenRow & { accessToken: string }>()
  for (const [p, u] of opts.tokens ?? []) {
    accounts.set(u, { id: u, name: u, userToken: null, status: 'active' })
    tokens.set(`${p}/${u}`, {
      pageId: p,
      accountId: u,
      accessToken: 'enc:x',
      status: 'active',
      lastUsedAt: null,
      accountStatus: 'active',
    })
  }
  const pageStatus = new Map<string, PageRow['status']>(
    (opts.pagesInTool ?? []).map((id) => [id, 'active']),
  )
  const rows = () => [...tokens.values()]
  const repo = {
    tokens,
    async upsertAccount(a: {
      id: string
      name: string
      userToken: string | null
    }) {
      accounts.set(a.id, { status: 'active', ...accounts.get(a.id), ...a })
    },
    async getAccount(id: string) {
      return (accounts.get(id) as never) ?? null
    },
    async setAccountStatus(id: string, status: string) {
      const a = accounts.get(id)
      if (a) a.status = status
    },
    async listAccounts() {
      return [...accounts.values()].map((a) => ({
        id: a.id,
        name: a.name,
        status: a.status,
        lastCheckedAt: null,
        hasUserToken: a.userToken !== null,
        pageCount: rows().filter((t) => t.accountId === a.id).length,
        activePageCount: rows().filter(
          (t) => t.accountId === a.id && t.status === 'active',
        ).length,
      }))
    },
    async deleteAccount(id: string) {
      const pageIds: string[] = []
      for (const [k, t] of tokens)
        if (t.accountId === id) {
          pageIds.push(t.pageId)
          tokens.delete(k)
        }
      accounts.delete(id)
      return { pageIds }
    },
    async upsertPageToken(t: {
      pageId: string
      accountId: string
      accessToken: string
    }) {
      tokens.set(`${t.pageId}/${t.accountId}`, {
        ...t,
        status: 'active',
        lastUsedAt: null,
        accountStatus: 'active',
      })
    },
    async tokensOfPage(pageId: string) {
      return rows().filter((t) => t.pageId === pageId)
    },
    async allTokens() {
      return rows()
    },
    async markInvalid(p: string, u: string) {
      const t = tokens.get(`${p}/${u}`)
      if (t) t.status = 'invalid'
    },
  }
  const pages = {
    async list() {
      return [...pageStatus.keys()].map(
        (id) => ({ id, name: id, status: pageStatus.get(id) }) as PageRow,
      )
    },
    async get(id: string) {
      return pageStatus.has(id)
        ? ({ id, name: id, status: pageStatus.get(id) } as PageRow)
        : null
    },
    async setStatus(id: string, s: PageRow['status']) {
      pageStatus.set(id, s)
    },
  }
  const graph = {
    async get(path: string) {
      if (path === '/oauth/access_token') return { access_token: 'LONG' }
      if (path === '/me') return opts.me ?? { id: 'u1', name: 'An' }
      if (path === '/me/accounts') return { data: opts.accounts ?? [] }
      throw new Error(`no response for ${path}`)
    },
  } as never
  const invalidated: string[] = []
  const svc = createAccountsService({
    onTokenInvalid: async (p, a) => {
      invalidated.push(`${p}/${a}`)
      await repo.markInvalid(p, a)
    },
    repo: repo as unknown as AccountsRepository,
    pages,
    graph,
    cipher,
    settings: {
      getAppCredentials: async () => ({ appId: 'a', appSecret: 's' }),
    },
  })
  return { svc, repo, pageStatus, accounts, invalidated }
}

describe('accounts service', () => {
  it('thêm tài khoản: liên kết trang đã có trong tool, liệt kê trang mới', async () => {
    const s = setup({
      pagesInTool: ['p1'],
      me: { id: 'u2', name: 'Bình' },
      accounts: [acc('p1', ['CREATE_CONTENT']), acc('p9', ['CREATE_CONTENT'])],
    })
    const r = await s.svc.add('short-token')
    expect(r.account).toMatchObject({
      id: 'u2',
      name: 'Bình',
      status: 'active',
    })
    expect(r.linked).toBe(1)
    expect(r.candidates.map((c) => c.id)).toEqual(['p9'])
    expect(s.repo.tokens.get('p1/u2')?.accessToken).toBe('enc:tok-p1')
    expect(s.accounts.get('u2')?.userToken).toBe('enc:LONG')
  })

  it('làm mới tài khoản đã tắt thì vẫn giữ tắt', async () => {
    const s = setup({
      pagesInTool: ['p1'],
      me: { id: 'u2', name: 'Bình' },
      accounts: [acc('p1', ['CREATE_CONTENT'])],
    })
    s.accounts.set('u2', {
      id: 'u2',
      name: 'Bình',
      userToken: 'enc:old',
      status: 'disabled',
    })
    const r = await s.svc.refresh('u2')
    expect(r.account.status).toBe('disabled')
  })

  it('làm mới mà tài khoản mất quyền ở trang cũ ⇒ báo token hỏng', async () => {
    const s = setup({
      pagesInTool: ['p1', 'p2'],
      me: { id: 'u2', name: 'Bình' },
      accounts: [acc('p1', ['CREATE_CONTENT'])],
      tokens: [['p2', 'u2']],
    })
    await s.svc.add('tok')
    expect(s.invalidated).toEqual(['p2/u2'])
  })

  it('xoá tài khoản cuối cùng của trang ⇒ trang token_invalid', async () => {
    const s = setup({ pagesInTool: ['p1'], tokens: [['p1', 'u2']] })
    await s.svc.remove('u2')
    expect(s.pageStatus.get('p1')).toBe('token_invalid')
  })
})
