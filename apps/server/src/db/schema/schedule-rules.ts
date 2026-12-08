import type { ScheduleRule } from '@tap/shared'
import {
  boolean,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

export const scheduleRules = pgTable(
  'schedule_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerType: text('owner_type').$type<'page' | 'group'>().notNull(),
    ownerId: text('owner_id').notNull(),
    rule: jsonb('rule').$type<ScheduleRule>().notNull(),
    enabled: boolean('enabled').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique('schedule_rules_owner_uq').on(t.ownerType, t.ownerId)],
)
