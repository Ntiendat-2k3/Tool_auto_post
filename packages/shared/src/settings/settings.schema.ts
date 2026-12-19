import { z } from 'zod'
import { PUBLISH_MODES } from '../pages/page.schema'

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'

export const MISSED_POLICIES = ['shift_next_slot', 'mark_missed'] as const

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
    autoCleanup: z.boolean().default(false),
    cleanupAfterDays: z.number().int().min(1).max(90).default(3),
    /** Cùng một video: số ngày tối thiểu trước khi tự đăng lên trang khác. */
    repostCooldownDays: z.number().int().min(0).max(60).default(3),
    /** Hai bài khác trang cách nhau tối thiểu (phút); 0 = tắt. */
    globalGapMinutes: z.number().int().min(0).max(60).default(4),
    /** Lệch giờ ngẫu nhiên tối đa cho quy tắc "cách N phút"/"khung cố định"; 0 = tắt. */
    jitterMinutes: z.number().int().min(0).max(60).default(15),
    telegramChatId: z.string().optional(),
    telegramDailySummary: z.boolean().default(true),
    telegramBotToken: z.string().optional(),
    geminiApiKey: z.string().optional(),
    geminiModel: z.string().trim().min(1).max(80).default(DEFAULT_GEMINI_MODEL),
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
  autoCleanup: z.boolean(),
  cleanupAfterDays: z.number().int(),
  repostCooldownDays: z.number().int(),
  globalGapMinutes: z.number().int(),
  jitterMinutes: z.number().int(),
  telegramChatId: z.string().optional(),
  telegramDailySummary: z.boolean(),
  hasTelegramBot: z.boolean(),
  hasGeminiApiKey: z.boolean(),
  geminiModel: z.string(),
})
export type SettingsResponse = z.infer<typeof settingsResponseSchema>
