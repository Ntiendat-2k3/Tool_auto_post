import { HttpError } from '../../lib/http-error'
import { type GraphClient, GraphError } from '../facebook/graph-client'
import { scrubToken } from '../facebook/graph-error'

export type FbPageAccount = {
  id: string
  name: string
  access_token?: string
  tasks?: string[]
  picture?: { data?: { url?: string } }
}

type AccountsResponse = {
  data: FbPageAccount[]
  paging?: { next?: string; cursors?: { after?: string } }
}

const MAX_ACCOUNT_PAGES = 20

/** Lỗi Graph ⇒ HttpError, message đã che token/secret. */
export function mapGraphError(e: unknown, secrets: string[] = []): never {
  if (e instanceof GraphError) {
    const msg = scrubToken(e.message, secrets)
    if (e.kind === 'token') throw new HttpError(400, 'invalid_user_token', msg)
    throw new HttpError(502, 'facebook_error', msg)
  }
  throw e
}

/** Đổi sang user token long-lived rồi lấy mọi trang người dùng quản lý. */
export async function fetchUserAccounts(
  graph: GraphClient,
  creds: { appId: string; appSecret: string },
  userToken: string,
): Promise<{ longToken: string; accounts: FbPageAccount[] }> {
  try {
    const exchanged = await graph.get<{ access_token: string }>(
      '/oauth/access_token',
      {
        grant_type: 'fb_exchange_token',
        client_id: creds.appId,
        client_secret: creds.appSecret,
        fb_exchange_token: userToken,
      },
      userToken,
    )
    const longToken = exchanged.access_token
    const accounts: FbPageAccount[] = []
    let after: string | undefined
    for (let i = 0; i < MAX_ACCOUNT_PAGES; i++) {
      const params: Record<string, string> = {
        fields: 'id,name,picture{url},access_token,tasks',
      }
      if (after) params.after = after
      const res = await graph.get<AccountsResponse>(
        '/me/accounts',
        params,
        longToken,
      )
      accounts.push(...res.data)
      after = res.paging?.cursors?.after
      if (!res.paging?.next || !after) break
    }
    return { longToken, accounts }
  } catch (e) {
    return mapGraphError(e, [creds.appSecret, userToken])
  }
}

/** Id và tên người dùng của user token. */
export async function fetchMe(
  graph: GraphClient,
  token: string,
  secrets: string[] = [],
): Promise<{ id: string; name: string }> {
  try {
    return await graph.get<{ id: string; name: string }>(
      '/me',
      { fields: 'id,name' },
      token,
    )
  } catch (e) {
    return mapGraphError(e, [token, ...secrets])
  }
}
