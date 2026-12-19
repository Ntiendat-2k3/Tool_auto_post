import { describeError } from '../../lib/describe-error'
import type { GraphClient } from '../facebook/graph-client'
import type { PagesRepository } from '../pages/pages.repository'
import type { SettingsService } from '../settings/settings.service'
import type { AccountsRepository } from './accounts.repository'

/**
 * Chuyển token cũ (`pages.access_token`) của trang chưa có page_tokens sang
 * page_tokens. Chuỗi mã hoá được chép nguyên. Lỗi mạng ⇒ bỏ qua, để lần sau.
 */
export async function backfillLegacyTokens(deps: {
  repo: Pick<
    AccountsRepository,
    | 'pagesWithoutTokens'
    | 'upsertAccount'
    | 'upsertPageToken'
    | 'markInvalid'
    | 'getAccount'
    | 'clearMigratedLegacyTokens'
  >
  pages: Pick<PagesRepository, 'get'>
  graph: GraphClient
  cipher: { decrypt(enc: string): string }
  settings: Pick<SettingsService, 'getAppCredentials'>
  log: (m: string) => void
}): Promise<{ moved: number; invalid: number; skipped: number }> {
  const { repo, graph, cipher, log } = deps
  await repo.clearMigratedLegacyTokens()
  const ids = await repo.pagesWithoutTokens()
  const out = { moved: 0, invalid: 0, skipped: 0 }
  const creds = await deps.settings.getAppCredentials()
  if (!creds) return { ...out, skipped: ids.length }
  for (const pageId of ids) {
    try {
      const page = await deps.pages.get(pageId)
      if (!page?.accessToken) {
        out.skipped++
        continue
      }
      const res = await graph.get<{
        data?: { is_valid?: boolean; user_id?: string }
      }>(
        '/debug_token',
        { input_token: cipher.decrypt(page.accessToken) },
        `${creds.appId}|${creds.appSecret}`,
      )
      const accountId = res.data?.user_id || `legacy:${pageId}`
      // Không ghi đè tên tài khoản đã có.
      if (!(await repo.getAccount(accountId)))
        await repo.upsertAccount({
          id: accountId,
          name: accountId,
          userToken: null,
        })
      await repo.upsertPageToken({
        pageId,
        accountId,
        accessToken: page.accessToken,
      })
      if (res.data?.is_valid === false) {
        await repo.markInvalid(pageId, accountId, 'Token không còn hợp lệ')
        out.invalid++
      } else out.moved++
    } catch (e) {
      out.skipped++
      log(`chuyển token cũ trang ${pageId} lỗi: ${describeError(e)}`)
    }
  }
  return out
}
