import type { AccountStatus, PageTokenStatus } from '@tap/shared'
import { and, eq, exists, isNotNull, isNull, notExists, sql } from 'drizzle-orm'
import type { createDb } from '../../db/client'
import { fbAccounts, pages, pageTokens } from '../../db/schema'
import type { TokenRow } from './choose-token'

type Db = ReturnType<typeof createDb>['db']

export type AccountRow = {
  id: string
  name: string
  userToken: string | null
  status: AccountStatus
}

export type AccountListRow = {
  id: string
  name: string
  status: AccountStatus
  lastCheckedAt: Date | null
  hasUserToken: boolean
  pageCount: number
  activePageCount: number
}

const tokenCols = {
  pageId: pageTokens.pageId,
  accountId: pageTokens.accountId,
  accessToken: pageTokens.accessToken,
  status: pageTokens.status,
  lastUsedAt: pageTokens.lastUsedAt,
  accountStatus: fbAccounts.status,
}

export function createAccountsRepository(db: Db) {
  return {
    /** `userToken` null thì giữ token cũ (nếu có). */
    async upsertAccount(a: {
      id: string
      name: string
      userToken: string | null
    }): Promise<void> {
      await db
        .insert(fbAccounts)
        .values({ id: a.id, name: a.name, userToken: a.userToken })
        .onConflictDoUpdate({
          target: fbAccounts.id,
          set: {
            name: a.name,
            ...(a.userToken !== null ? { userToken: a.userToken } : {}),
            updatedAt: new Date(),
          },
        })
    },

    async setAccountStatus(
      id: string,
      status: AccountStatus,
      checkedAt?: Date,
    ): Promise<void> {
      await db
        .update(fbAccounts)
        .set({
          status,
          updatedAt: new Date(),
          ...(checkedAt ? { lastCheckedAt: checkedAt } : {}),
        })
        .where(eq(fbAccounts.id, id))
    },

    async getAccount(id: string): Promise<AccountRow | null> {
      const [r] = await db
        .select({
          id: fbAccounts.id,
          name: fbAccounts.name,
          userToken: fbAccounts.userToken,
          status: fbAccounts.status,
        })
        .from(fbAccounts)
        .where(eq(fbAccounts.id, id))
      return r ?? null
    },

    async listAccounts(): Promise<AccountListRow[]> {
      const rows = await db
        .select({
          id: fbAccounts.id,
          name: fbAccounts.name,
          status: fbAccounts.status,
          lastCheckedAt: fbAccounts.lastCheckedAt,
          hasUserToken: sql<boolean>`${fbAccounts.userToken} is not null`,
          pageCount: sql<number>`count(${pageTokens.pageId})::int`,
          activePageCount: sql<number>`count(${pageTokens.pageId}) filter (where ${pageTokens.status} = 'active')::int`,
        })
        .from(fbAccounts)
        .leftJoin(pageTokens, eq(pageTokens.accountId, fbAccounts.id))
        .groupBy(fbAccounts.id)
        .orderBy(fbAccounts.name)
      return rows
    },

    /** Xoá page token rồi tài khoản; trả các trang có token bị xoá. */
    async deleteAccount(id: string): Promise<{ pageIds: string[] }> {
      const removed = await db
        .delete(pageTokens)
        .where(eq(pageTokens.accountId, id))
        .returning({ pageId: pageTokens.pageId })
      await db.delete(fbAccounts).where(eq(fbAccounts.id, id))
      return { pageIds: removed.map((r) => r.pageId) }
    },

    /** Ghi (hoặc thay) token và bật lại `active`. `accessToken` đã mã hoá. */
    async upsertPageToken(t: {
      pageId: string
      accountId: string
      accessToken: string
    }): Promise<void> {
      await db
        .insert(pageTokens)
        .values({ ...t, status: 'active' })
        .onConflictDoUpdate({
          target: [pageTokens.pageId, pageTokens.accountId],
          set: {
            accessToken: t.accessToken,
            status: 'active',
            lastError: null,
          },
        })
      // Trang đã dùng page_tokens: bỏ token cũ để xoá tài khoản không làm nó quay lại.
      await db
        .update(pages)
        .set({ accessToken: null })
        .where(eq(pages.id, t.pageId))
    },

    async tokensOfPage(pageId: string): Promise<TokenRow[]> {
      return db
        .select(tokenCols)
        .from(pageTokens)
        .innerJoin(fbAccounts, eq(fbAccounts.id, pageTokens.accountId))
        .where(eq(pageTokens.pageId, pageId))
    },

    async allTokens(): Promise<TokenRow[]> {
      return db
        .select(tokenCols)
        .from(pageTokens)
        .innerJoin(fbAccounts, eq(fbAccounts.id, pageTokens.accountId))
    },

    async markUsed(pageId: string, accountId: string, at: Date): Promise<void> {
      await db
        .update(pageTokens)
        .set({ lastUsedAt: at })
        .where(
          and(
            eq(pageTokens.pageId, pageId),
            eq(pageTokens.accountId, accountId),
          ),
        )
    },

    async markInvalid(
      pageId: string,
      accountId: string,
      error: string,
    ): Promise<void> {
      await db
        .update(pageTokens)
        .set({ status: 'invalid', lastError: error })
        .where(
          and(
            eq(pageTokens.pageId, pageId),
            eq(pageTokens.accountId, accountId),
          ),
        )
    },

    async setTokenStatus(
      pageId: string,
      accountId: string,
      status: PageTokenStatus,
    ): Promise<void> {
      await db
        .update(pageTokens)
        .set({ status, ...(status === 'active' ? { lastError: null } : {}) })
        .where(
          and(
            eq(pageTokens.pageId, pageId),
            eq(pageTokens.accountId, accountId),
          ),
        )
    },

    /** Bỏ token cũ của mọi trang đã có page_tokens. */
    async clearMigratedLegacyTokens(): Promise<void> {
      await db
        .update(pages)
        .set({ accessToken: null })
        .where(
          and(
            isNotNull(pages.accessToken),
            exists(
              db
                .select({ x: sql`1` })
                .from(pageTokens)
                .where(eq(pageTokens.pageId, pages.id)),
            ),
          ),
        )
    },

    /** Trang chưa xoá, có token cũ nhưng chưa có dòng page_tokens nào. */
    async pagesWithoutTokens(): Promise<string[]> {
      const rows = await db
        .select({ id: pages.id })
        .from(pages)
        .where(
          and(
            isNull(pages.removedAt),
            isNotNull(pages.accessToken),
            notExists(
              db
                .select({ x: sql`1` })
                .from(pageTokens)
                .where(eq(pageTokens.pageId, pages.id)),
            ),
          ),
        )
      return rows.map((r) => r.id)
    },

    async adminsByPage(): Promise<
      Record<string, { active: number; total: number; names: string[] }>
    > {
      const rows = await db
        .select({
          pageId: pageTokens.pageId,
          name: fbAccounts.name,
          status: pageTokens.status,
          accountStatus: fbAccounts.status,
        })
        .from(pageTokens)
        .innerJoin(fbAccounts, eq(fbAccounts.id, pageTokens.accountId))
      const out: Record<
        string,
        { active: number; total: number; names: string[] }
      > = {}
      for (const r of rows) {
        const o = out[r.pageId] ?? { active: 0, total: 0, names: [] }
        o.total++
        if (r.status === 'active' && r.accountStatus !== 'disabled') o.active++
        o.names.push(r.name)
        out[r.pageId] = o
      }
      return out
    },
  }
}

export type AccountsRepository = ReturnType<typeof createAccountsRepository>
