import {
  DEFAULT_GEMINI_MODEL,
  type SettingsResponse,
  settingsSchema,
} from '@tap/shared'
import { HttpError } from '../../lib/http-error'
import type { SettingsRepository } from './settings.repository'

type Cipher = { encrypt(plain: string): string; decrypt(enc: string): string }

export type SettingsView = SettingsResponse
export type SchedulingParams = {
  spacingMinMinutes: number
  spacingMaxMinutes: number
  missedGraceHours: number
  missedPolicy: 'shift_next_slot' | 'mark_missed'
  globalGapMinutes: number
  jitterMinutes: number
}

const DEFAULTS = {
  fbAppId: '',
  spacingMinMinutes: 3,
  spacingMaxMinutes: 8,
  missedGraceHours: 6,
  defaultPublishMode: 'tool' as const,
  missedPolicy: 'shift_next_slot' as const,
  inboxDir: 'data/inbox',
  cleanupAfterDays: 3,
  repostCooldownDays: 3,
  globalGapMinutes: 4,
  jitterMinutes: 15,
}

function num(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback
  const n = Number(raw)
  return Number.isFinite(n) ? n : fallback
}

export function createSettingsService(deps: {
  repo: SettingsRepository
  cipher: Cipher
  envGeminiKey?: string
}) {
  const { repo, cipher } = deps

  function toView(kv: Record<string, string>): SettingsView {
    return {
      fbAppId: kv.fbAppId ?? DEFAULTS.fbAppId,
      hasAppSecret: Boolean(kv.fbAppSecret),
      defaultPublishMode:
        kv.defaultPublishMode === 'facebook' ? 'facebook' : 'tool',
      inboxDir: kv.inboxDir ?? DEFAULTS.inboxDir,
      autoCleanup: kv.autoCleanup === 'true',
      cleanupAfterDays: num(kv.cleanupAfterDays, DEFAULTS.cleanupAfterDays),
      repostCooldownDays: num(
        kv.repostCooldownDays,
        DEFAULTS.repostCooldownDays,
      ),
      ...(kv.telegramChatId ? { telegramChatId: kv.telegramChatId } : {}),
      telegramDailySummary: kv.telegramDailySummary !== 'false',
      hasTelegramBot: Boolean(kv.telegramBotToken),
      hasGeminiApiKey: Boolean(kv.geminiApiKey),
      geminiModel: kv.geminiModel?.trim() || DEFAULT_GEMINI_MODEL,
      ...toScheduling(kv),
    }
  }

  function toScheduling(kv: Record<string, string>): SchedulingParams {
    return {
      spacingMinMinutes: num(kv.spacingMinMinutes, DEFAULTS.spacingMinMinutes),
      spacingMaxMinutes: num(kv.spacingMaxMinutes, DEFAULTS.spacingMaxMinutes),
      missedGraceHours: num(kv.missedGraceHours, DEFAULTS.missedGraceHours),
      missedPolicy:
        kv.missedPolicy === 'mark_missed' ? 'mark_missed' : 'shift_next_slot',
      globalGapMinutes: num(kv.globalGapMinutes, DEFAULTS.globalGapMinutes),
      jitterMinutes: num(kv.jitterMinutes, DEFAULTS.jitterMinutes),
    }
  }

  return {
    async get(): Promise<SettingsView> {
      return toView(await repo.getAll())
    },

    async update(input: unknown): Promise<SettingsView> {
      const parsed = settingsSchema.safeParse(input)
      if (!parsed.success) {
        throw new HttpError(
          400,
          'invalid_input',
          parsed.error.issues.map((i) => i.message).join('; '),
        )
      }
      const { fbAppSecret, telegramBotToken, ...rest } = parsed.data
      const kv: Record<string, string> = {
        geminiModel: rest.geminiModel,
        fbAppId: rest.fbAppId,
        spacingMinMinutes: String(rest.spacingMinMinutes),
        spacingMaxMinutes: String(rest.spacingMaxMinutes),
        missedGraceHours: String(rest.missedGraceHours),
        defaultPublishMode: rest.defaultPublishMode,
        missedPolicy: rest.missedPolicy,
        inboxDir: rest.inboxDir,
        autoCleanup: String(rest.autoCleanup),
        cleanupAfterDays: String(rest.cleanupAfterDays),
        repostCooldownDays: String(rest.repostCooldownDays),
        globalGapMinutes: String(rest.globalGapMinutes),
        jitterMinutes: String(rest.jitterMinutes),
        telegramChatId: rest.telegramChatId ?? '',
        telegramDailySummary: String(rest.telegramDailySummary),
      }
      if (rest.geminiApiKey?.trim())
        kv.geminiApiKey = cipher.encrypt(rest.geminiApiKey.trim())
      if (fbAppSecret) kv.fbAppSecret = cipher.encrypt(fbAppSecret)
      if (telegramBotToken)
        kv.telegramBotToken = cipher.encrypt(telegramBotToken)
      await repo.setMany(kv)
      return toView(await repo.getAll())
    },

    async getGeminiConfig() {
      const kv = await repo.getAll()
      const model = kv.geminiModel?.trim() || DEFAULT_GEMINI_MODEL
      if (kv.geminiApiKey)
        return {
          model,
          apiKey: cipher.decrypt(kv.geminiApiKey),
          source: 'settings' as const,
        }
      const apiKey = deps.envGeminiKey?.trim() || null
      return {
        model,
        apiKey,
        source: apiKey ? ('env' as const) : ('none' as const),
      }
    },
    async getAppCredentials(): Promise<{
      appId: string
      appSecret: string
    } | null> {
      const kv = await repo.getAll()
      if (!kv.fbAppId || !kv.fbAppSecret) return null
      return { appId: kv.fbAppId, appSecret: cipher.decrypt(kv.fbAppSecret) }
    },

    /** Chỉ dùng trong server (notifier): có token đã giải mã, không bao giờ trả qua HTTP. */
    async getTelegramConfig(): Promise<{
      token: string
      chatId: string
      dailySummary: boolean
    } | null> {
      const kv = await repo.getAll()
      if (!kv.telegramBotToken || !kv.telegramChatId) return null
      return {
        token: cipher.decrypt(kv.telegramBotToken),
        chatId: kv.telegramChatId,
        dailySummary: kv.telegramDailySummary !== 'false',
      }
    },

    async getSchedulingParams(): Promise<SchedulingParams> {
      return toScheduling(await repo.getAll())
    },
  }
}

export type SettingsService = ReturnType<typeof createSettingsService>
