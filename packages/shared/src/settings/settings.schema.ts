import { z } from 'zod'
import { PUBLISH_MODES } from '../pages/page.schema'

export const MISSED_POLICIES = ['shift_next_slot', 'mark_missed'] as const
export const INBOX_CAPTION_SOURCES = [
  'pool_then_filename',
  'filename',
  'empty',
] as const

/** `fbAppSecret`, `telegramBotToken` chỉ có chiều ghi; GET trả `hasAppSecret`, `hasTelegramBot`. */
export const settingsSchema = z
  .object({
    fbAppId: z.string(),
    fbAppSecret: z.string().optional(),
    spacingMinMinutes: z.number().int().min(0),
    spacingMaxMinutes: z.number().int().min(0),
    missedGraceHours: z.number().int().min(1),
    defaultPublishMode: z.enum(PUBLISH_MODES).default('tool'),
    missedPolicy: z.enum(MISSED_POLICIES).default('shift_next_slot'),
    inboxDir: z.string().default('data/inbox'),
    inboxCaptionSource: z
      .enum(INBOX_CAPTION_SOURCES)
      .default('pool_then_filename'),
    autoCleanup: z.boolean().default(false),
    cleanupAfterDays: z.number().int().min(1).max(90).default(3),
    telegramChatId: z.string().optional(),
    telegramDailySummary: z.boolean().default(true),
    telegramBotToken: z.string().optional(),
  })
  .refine((s) => s.spacingMaxMinutes >= s.spacingMinMinutes, {
    path: ['spacingMaxMinutes'],
    message: 'spacingMaxMinutes phải >= spacingMinMinutes',
  })
export type Settings = z.infer<typeof settingsSchema>
/** Dạng đầu vào (trước khi áp mặc định) — client có thể bỏ qua các trường mới. */
export type SettingsInput = z.input<typeof settingsSchema>

export const settingsResponseSchema = z.object({
  fbAppId: z.string(),
  hasAppSecret: z.boolean(),
  spacingMinMinutes: z.number().int(),
  spacingMaxMinutes: z.number().int(),
  missedGraceHours: z.number().int(),
  defaultPublishMode: z.enum(PUBLISH_MODES),
  missedPolicy: z.enum(MISSED_POLICIES),
  inboxDir: z.string(),
  inboxCaptionSource: z.enum(INBOX_CAPTION_SOURCES),
  autoCleanup: z.boolean(),
  cleanupAfterDays: z.number().int(),
  telegramChatId: z.string().optional(),
  telegramDailySummary: z.boolean(),
  hasTelegramBot: z.boolean(),
})
export type SettingsResponse = z.infer<typeof settingsResponseSchema>
