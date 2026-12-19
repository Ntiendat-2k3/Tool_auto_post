import { HttpError } from '../../lib/http-error'
import { type GraphClient, GraphError } from '../facebook/graph-client'
import type { PageRow, PagesRepository } from '../pages/pages.repository'
import type { SettingsService } from '../settings/settings.service'
import type { AccountsRepository } from './accounts.repository'
import { chooseToken } from './choose-token'

type Cipher = { encrypt(plain: string): string; decrypt(enc: string): string }

export type PickedToken = {
  token: string
  /** null = token cũ của trang (chưa chuyển sang page_tokens). */
  accountId: string | null
}

/** Chọn page token theo vòng xoay và đánh dấu token dùng được / hỏng. */
export function createTokensService(deps: {
  repo: Pick<
    AccountsRepository,
    | 'tokensOfPage'
    | 'markUsed'
    | 'markInvalid'
    | 'setTokenStatus'
    | 'getAccount'
    | 'allTokens'
  >
  pages: Pick<PagesRepository, 'get' | 'setStatus'>
  cipher: Cipher
  graph: GraphClient
  settings: Pick<SettingsService, 'getAppCredentials'>
  notify?: (text: string) => Promise<void>
  /** Gọi sau khi một token bị đánh invalid (vd kiểm tra lại bài đã hẹn). */
  onInvalid?: (pageId: string, accountId: string) => Promise<void>
  now?: () => Date
  rng?: () => number
}) {
  const { repo, pages, cipher, graph } = deps
  const now = deps.now ?? (() => new Date())
  const rng = deps.rng ?? Math.random

  const missing = () =>
    new HttpError(409, 'token_missing', 'Trang chưa có token')

  /** Token hợp lệ theo `/debug_token`; lỗi không phải lỗi token thì null (không rõ). */
  async function isValid(token: string): Promise<boolean | null> {
    const creds = await deps.settings.getAppCredentials()
    if (!creds) return null
    try {
      const res = await graph.get<{ data?: { is_valid?: boolean } }>(
        '/debug_token',
        { input_token: token },
        `${creds.appId}|${creds.appSecret}`,
      )
      return res.data?.is_valid === true
    } catch (e) {
      if (e instanceof GraphError && e.kind === 'token') return false
      return null
    }
  }

  async function setPageStatus(page: PageRow, hasToken: boolean) {
    // Ý định của người dùng thắng: trang đã tắt thì không đổi status.
    if (page.status === 'disabled') return
    const next = hasToken ? 'active' : 'token_invalid'
    if (page.status !== next) await pages.setStatus(page.id, next)
  }

  return {
    async pickToken(
      pageId: string,
      exclude?: Set<string>,
    ): Promise<PickedToken> {
      const rows = await repo.tokensOfPage(pageId)
      if (rows.length === 0) {
        const page = await pages.get(pageId)
        if (!page?.accessToken) throw missing()
        return { token: cipher.decrypt(page.accessToken), accountId: null }
      }
      const picked = chooseToken(rows, rng, exclude)
      if (!picked) throw missing()
      return {
        token: cipher.decrypt(picked.accessToken),
        accountId: picked.accountId,
      }
    },

    async markUsed(pageId: string, accountId: string | null): Promise<void> {
      if (accountId === null) return
      await repo.markUsed(pageId, accountId, now())
    },

    async markInvalid(
      pageId: string,
      accountId: string | null,
      error: string,
    ): Promise<void> {
      if (accountId === null) return
      await repo.markInvalid(pageId, accountId, error)
      const [account, page] = await Promise.all([
        repo.getAccount(accountId),
        pages.get(pageId),
      ])
      await deps
        .notify?.(
          `Tài khoản ${account?.name ?? accountId} mất quyền đăng trang ${page?.name ?? pageId}`,
        )
        .catch(() => {})
      await deps.onInvalid?.(pageId, accountId).catch(() => {})
    },

    /**
     * Kiểm tra từng token của trang bằng `/debug_token`, bật/tắt token theo kết
     * quả, rồi đặt trang `active` nếu còn token dùng được, ngược lại `token_invalid`.
     * Trang chưa có page_tokens thì kiểm tra token cũ của trang.
     */
    async checkPage(pageId: string): Promise<{ active: number }> {
      const page = await pages.get(pageId)
      if (!page) throw new HttpError(404, 'not_found', 'Không tìm thấy trang')
      const rows = await repo.tokensOfPage(pageId)
      if (rows.length === 0) {
        const valid = page.accessToken
          ? await isValid(cipher.decrypt(page.accessToken))
          : false
        if (valid !== null) await setPageStatus(page, valid)
        return { active: valid ? 1 : 0 }
      }
      let active = 0
      for (const t of rows) {
        const valid = await isValid(cipher.decrypt(t.accessToken))
        if (valid === true && t.status !== 'active')
          await repo.setTokenStatus(pageId, t.accountId, 'active')
        if (valid === false && t.status === 'active')
          await repo.markInvalid(pageId, t.accountId, 'Token không còn hợp lệ')
        const nowActive = valid === null ? t.status === 'active' : valid
        if (nowActive && t.accountStatus !== 'disabled') active++
      }
      await setPageStatus(page, active > 0)
      return { active }
    },

    /** Kiểm tra mọi trang đang có page token. */
    async checkAll(): Promise<void> {
      const pageIds = [
        ...new Set((await repo.allTokens()).map((t) => t.pageId)),
      ]
      for (const id of pageIds) await this.checkPage(id)
    },
  }
}

export type TokensService = ReturnType<typeof createTokensService>
