import { describe, expect, it } from 'vitest'
import { settingsSchema } from './settings.schema'

describe('settingsSchema', () => {
  it('điền mặc định cho các trường mới', () => {
    const s = settingsSchema.parse({
      fbAppId: 'x',
      spacingMinMinutes: 3,
      spacingMaxMinutes: 8,
      missedGraceHours: 6,
    })
    expect(s.missedPolicy).toBe('shift_next_slot')
    expect(s.autoCleanup).toBe(false)
    expect(s.cleanupAfterDays).toBe(3)
    expect(s.telegramDailySummary).toBe(true)
    expect(s.defaultPublishMode).toBe('tool')
  })
})
