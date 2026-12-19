import type { AccountStatus, PageTokenStatus } from '@tap/shared'
import { pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'
import { pages } from './pages'

/** Tài khoản Facebook (quản trị viên thật) dùng để lấy page token. */
export const fbAccounts = pgTable('fb_accounts', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** User token long-lived đã mã hoá; null với tài khoản chuyển từ token cũ. */
  userToken: text('user_token'),
  status: text('status').$type<AccountStatus>().notNull().default('active'),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/** Page token của một trang lấy qua một tài khoản. */
export const pageTokens = pgTable(
  'page_tokens',
  {
    pageId: text('page_id')
      .notNull()
      .references(() => pages.id, { onDelete: 'cascade' }),
    accountId: text('account_id')
      .notNull()
      .references(() => fbAccounts.id, { onDelete: 'cascade' }),
    /** Đã mã hoá. */
    accessToken: text('access_token').notNull(),
    status: text('status').$type<PageTokenStatus>().notNull().default('active'),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    lastError: text('last_error'),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.accountId] })],
)
