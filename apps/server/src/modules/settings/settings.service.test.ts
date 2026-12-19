import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createCipher } from '../../lib/crypto'
import { HttpError } from '../../lib/http-error'
import { createSettingsService } from './settings.service'

function setup(envGeminiKey?: string) {
  const store = new Map<string, string>()
  const repo = {
    async getAll() {
      return Object.fromEntries(store)
    },
    async setMany(kv: Record<string, string>) {
      for (const [k, v] of Object.entries(kv)) store.set(k, v)
    },
  }
  const cipher = createCipher(randomBytes(32).toString('base64'))
  return { store, svc: createSettingsService({ repo, cipher, envGeminiKey }) }
}

const base = {
  fbAppId: 'app1',
  spacingMinMinutes: 2,
  spacingMaxMinutes: 5,
  missedGraceHours: 4,
}

describe('settings service', () => {
  it('DB trống trả mặc định', async () => {
    const { svc } = setup()
    expect(await svc.get()).toEqual({
      fbAppId: '',
      hasAppSecret: false,
      spacingMinMinutes: 3,
      spacingMaxMinutes: 8,
      missedGraceHours: 6,
      defaultPublishMode: 'tool',
      missedPolicy: 'shift_next_slot',
      inboxDir: 'data/inbox',
      autoCleanup: false,
      cleanupAfterDays: 3,
      repostCooldownDays: 3,
      globalGapMinutes: 4,
      jitterMinutes: 15,
      telegramDailySummary: true,
      hasTelegramBot: false,
      hasGeminiApiKey: false,
      geminiModel: 'gemini-3.5-flash-lite',
    })
    expect(await svc.getAppCredentials()).toBeNull()
  })

  it('secret lưu dạng mã hoá, giải mã được', async () => {
    const { svc, store } = setup()
    const view = await svc.update({ ...base, fbAppSecret: 's' })
    expect(view.hasAppSecret).toBe(true)
    expect(JSON.stringify(view)).not.toContain('"s"')
    expect(store.get('fbAppSecret')).not.toBe('s')
    expect(await svc.getAppCredentials()).toEqual({
      appId: 'app1',
      appSecret: 's',
    })
    expect(await svc.getSchedulingParams()).toEqual({
      spacingMinMinutes: 2,
      spacingMaxMinutes: 5,
      missedGraceHours: 4,
      missedPolicy: 'shift_next_slot',
      globalGapMinutes: 4,
      jitterMinutes: 15,
    })
  })

  it('max < min ném HttpError 400', async () => {
    const { svc } = setup()
    await expect(
      svc.update({ ...base, spacingMinMinutes: 9, spacingMaxMinutes: 1 }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      svc.update({ ...base, spacingMinMinutes: 9, spacingMaxMinutes: 1 }),
    ).rejects.toBeInstanceOf(HttpError)
  })

  it('không gửi hoặc gửi rỗng fbAppSecret thì giữ secret cũ', async () => {
    const { svc } = setup()
    await svc.update({ ...base, fbAppSecret: 's' })
    await svc.update({ ...base, fbAppId: 'app2' })
    await svc.update({ ...base, fbAppId: 'app3', fbAppSecret: '' })
    expect(await svc.getAppCredentials()).toEqual({
      appId: 'app3',
      appSecret: 's',
    })
  })
})
it('keeps encrypted Gemini settings on blank input and prioritizes them over env', async () => {
  const { store, svc } = setup('fallback')
  expect(await svc.getGeminiConfig()).toMatchObject({
    source: 'env',
    apiKey: 'fallback',
  })
  await svc.update({ ...base, geminiApiKey: 'private', geminiModel: 'custom' })
  expect(store.get('geminiApiKey')).not.toBe('private')
  await svc.update({ ...base, geminiApiKey: ' ', geminiModel: 'custom' })
  expect(await svc.get()).not.toHaveProperty('geminiApiKey')
  expect(await svc.get()).toMatchObject({
    hasGeminiApiKey: true,
    geminiModel: 'custom',
  })
  expect(await svc.getGeminiConfig()).toEqual({
    source: 'settings',
    apiKey: 'private',
    model: 'custom',
  })
})
