import type { SettingsResponse } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TelegramSettings } from './TelegramSettings'

afterEach(cleanup)

const settings: SettingsResponse = {
  fbAppId: '1',
  hasAppSecret: true,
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
  geminiModel: 'gemini-2.5-flash',
}

describe('TelegramSettings', () => {
  it('chưa có Chat ID thì không gửi thử được', () => {
    render(
      <TelegramSettings
        settings={settings}
        onDetect={vi.fn()}
        onSave={vi.fn()}
        onTest={vi.fn()}
      />,
    )
    expect(
      screen.getByRole('button', { name: 'Gửi thử' }).hasAttribute('disabled'),
    ).toBe(true)
  })

  it('detect-chat trả về 1 chat thì tự chọn chat đó', async () => {
    const onDetect = vi
      .fn()
      .mockResolvedValue([{ chatId: '-100123', title: 'Nhóm báo cáo' }])
    const onSave = vi.fn().mockResolvedValue(undefined)
    render(
      <TelegramSettings
        settings={settings}
        onDetect={onDetect}
        onSave={onSave}
        onTest={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByLabelText('Bot Token'), {
      target: { value: '123:abc' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tự lấy Chat ID' }))
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        telegramBotToken: '123:abc',
        telegramChatId: '-100123',
      }),
    )
    expect(onDetect).toHaveBeenCalledWith('123:abc')
    expect(screen.getByText('Đã chọn: Nhóm báo cáo (-100123)')).toBeTruthy()
  })
})
