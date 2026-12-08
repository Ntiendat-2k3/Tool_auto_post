import { bigserial, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

/** Kết quả nhập file gần đây; worker ghi, API đọc (hai tiến trình riêng). */
export const inboxRecent = pgTable('inbox_recent', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  file: text('file').notNull(),
  result: text('result').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
})
