import type { AlertSeverity } from '@tap/shared'
import { sql } from 'drizzle-orm'
import {
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

export const alerts = pgTable(
  'alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull(),
    scope: text('scope').notNull().default(''),
    severity: text('severity').$type<AlertSeverity>().notNull(),
    message: text('message').notNull(),
    fixHint: text('fix_hint'),
    fixPath: text('fix_path'),
    firstSeen: timestamp('first_seen', { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSeen: timestamp('last_seen', { withTimezone: true })
      .notNull()
      .defaultNow(),
    count: integer('count').notNull().default(1),
    dismissed: boolean('dismissed').notNull().default(false),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('alerts_code_scope_open_uq')
      .on(t.code, t.scope)
      .where(sql`${t.resolvedAt} is null`),
  ],
)
