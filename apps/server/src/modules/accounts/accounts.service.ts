import type { AccountDto } from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import type { GraphClient } from '../facebook/graph-client'
import type { PagesRepository } from '../pages/pages.repository'
import type { PageCandidate } from '../pages/pages.service'
import type { SettingsService } from '../settings/settings.service'
import type { AccountListRow, AccountsRepository } from './accounts.repository'
import {
  type FbPageAccount,
  fetchMe,
  fetchUserAccounts,
} from './facebook-accounts'

type Cipher = { encrypt(plain: string): string; decrypt(enc: string): string }

export type AddAccountResult = {
  account: AccountDto
  linked: number
  candidates: PageCandidate[]
}

const canPost = (a: FbPageAccount) =>
  Boolean(a.access_token) && (a.tasks ?? []).includes('CREATE_CONTENT')

function toDto(r: AccountListRow): AccountDto {
  return {
    id: r.id,
    name: r.name,
    status: r.status,
    pageCount: r.pageCount,
    activePageCount: r.activePageCount,
    lastCheckedAt: r.lastCheckedAt?.toISOString() ?? null,
    hasUserToken: r.hasUserToken,
  }
}

/** Quản lý tài khoản Facebook (quản trị viên) và page token lấy qua họ. */
export function createAccountsService(deps: {
  repo: Pick<
    AccountsRepository,
    | 'upsertAccount'
    | 'getAccount'
    | 'setAccountStatus'
    | 'listAccounts'
    | 'deleteAccount'
    | 'upsertPageToken'
    | 'tokensOfPage'
    | 'allTokens'
    | 'markInvalid'
  >
  pages: Pick<PagesRepository, 'list' | 'setStatus' | 'get'>
  graph: GraphClient
  cipher: Cipher
  settings: Pick<SettingsService, 'getAppCredentials'>
  /** Đánh token hỏng kèm thông báo và kiểm tra bài hẹn (TokensService.markInvalid). */
  onTokenInvalid?: (
    pageId: string,
    accountId: string,
    error: string,
  ) => Promise<void>
  now?: () => Date
}) {
  const { repo, pages, graph, cipher } = deps
  const now = deps.now ?? (() => new Date())

  async function requireCredentials() {
    const creds = await deps.settings.getAppCredentials()
    if (!creds)
      throw new HttpError(
        400,
        'app_not_configured',
        'Chưa cấu hình Facebook App ID/Secret',
      )
    return creds
  }

  async function requireDto(id: string): Promise<AccountDto> {
    const row = (await repo.listAccounts()).find((a) => a.id === id)
    if (!row) throw new HttpError(404, 'not_found', 'Không tìm thấy tài khoản')
    return toDto(row)
  }

  /** Trang không còn token dùng được ⇒ token_invalid (trừ trang đã tắt). */
  async function syncPageStatus(pageId: string) {
    const page = await pages.get(pageId)
    if (!page || page.status === 'disabled') return
    const usable = (await repo.tokensOfPage(pageId)).some(
      (t) => t.status === 'active' && t.accountStatus !== 'disabled',
    )
    const next = usable ? 'active' : 'token_invalid'
    if (page.status !== next) await pages.setStatus(pageId, next)
  }

  /**
   * Ghi page token của tài khoản cho các trang đã có trong tool (có quyền tạo
   * nội dung). `onlyPages` giới hạn trang được liên kết.
   */
  async function link(
    accountId: string,
    accounts: FbPageAccount[],
    onlyPages?: Set<string>,
  ): Promise<{ linked: number; candidates: PageCandidate[] }> {
    const inTool = new Set((await pages.list()).map((p) => p.id))
    let linked = 0
    const seen = new Set<string>()
    for (const a of accounts) {
      if (!inTool.has(a.id) || !canPost(a)) continue
      if (onlyPages && !onlyPages.has(a.id)) continue
      await repo.upsertPageToken({
        pageId: a.id,
        accountId,
        accessToken: cipher.encrypt(a.access_token ?? ''),
      })
      seen.add(a.id)
      linked++
      await syncPageStatus(a.id)
    }
    if (!onlyPages) {
      // Tài khoản không còn quyền ở trang cũ ⇒ token đó hỏng.
      for (const t of await repo.allTokens()) {
        if (t.accountId !== accountId || seen.has(t.pageId)) continue
        if (t.status === 'active') {
          await (deps.onTokenInvalid ?? repo.markInvalid)(
            t.pageId,
            accountId,
            'Tài khoản không còn quyền đăng trang',
          )
          await syncPageStatus(t.pageId)
        }
      }
    }
    const candidates = accounts
      .filter((a) => !inTool.has(a.id) && a.access_token)
      .map((a) => ({
        id: a.id,
        name: a.name,
        pictureUrl: a.picture?.data?.url ?? null,
      }))
    return { linked, candidates }
  }

  /** Lưu user token mới; tài khoản người dùng đã tắt thì vẫn giữ tắt. */
  async function saveAccount(
    me: { id: string; name: string },
    longToken: string,
  ) {
    const existing = await repo.getAccount(me.id)
    await repo.upsertAccount({
      id: me.id,
      name: me.name,
      userToken: cipher.encrypt(longToken),
    })
    await repo.setAccountStatus(
      me.id,
      existing?.status === 'disabled' ? 'disabled' : 'active',
      now(),
    )
  }

  async function connect(userToken: string): Promise<AddAccountResult> {
    const creds = await requireCredentials()
    const { longToken, accounts } = await fetchUserAccounts(
      graph,
      creds,
      userToken,
    )
    const me = await fetchMe(graph, longToken, [creds.appSecret, userToken])
    await saveAccount(me, longToken)
    const r = await link(me.id, accounts)
    return { account: await requireDto(me.id), ...r }
  }

  return {
    add: (userToken: string) => connect(userToken),

    async refresh(id: string): Promise<AddAccountResult> {
      const account = await repo.getAccount(id)
      if (!account)
        throw new HttpError(404, 'not_found', 'Không tìm thấy tài khoản')
      if (!account.userToken)
        throw new HttpError(
          400,
          'no_user_token',
          'Tài khoản chưa có user token, hãy thêm lại tài khoản',
        )
      try {
        return await connect(cipher.decrypt(account.userToken))
      } catch (e) {
        if (e instanceof HttpError && e.code === 'invalid_user_token')
          await repo.setAccountStatus(id, 'token_invalid', now())
        throw e
      }
    },

    /** Liên kết tài khoản của user token với các trang vừa nhập. */
    async linkImported(
      longToken: string,
      accounts: FbPageAccount[],
      pageIds: string[],
    ): Promise<void> {
      const me = await fetchMe(graph, longToken)
      await saveAccount(me, longToken)
      await link(me.id, accounts, new Set(pageIds))
    },

    async list(): Promise<AccountDto[]> {
      return (await repo.listAccounts()).map(toDto)
    },

    async setStatus(id: string, status: string): Promise<AccountDto> {
      if (status !== 'active' && status !== 'disabled')
        throw new HttpError(400, 'invalid_input', 'Trạng thái không hợp lệ')
      if (!(await repo.getAccount(id)))
        throw new HttpError(404, 'not_found', 'Không tìm thấy tài khoản')
      await repo.setAccountStatus(id, status)
      const pageIds = new Set(
        (await repo.allTokens())
          .filter((t) => t.accountId === id)
          .map((t) => t.pageId),
      )
      for (const p of pageIds) await syncPageStatus(p)
      return requireDto(id)
    },

    async remove(id: string): Promise<void> {
      if (!(await repo.getAccount(id)))
        throw new HttpError(404, 'not_found', 'Không tìm thấy tài khoản')
      const { pageIds } = await repo.deleteAccount(id)
      for (const p of pageIds) await syncPageStatus(p)
    },
  }
}

export type AccountsService = ReturnType<typeof createAccountsService>
