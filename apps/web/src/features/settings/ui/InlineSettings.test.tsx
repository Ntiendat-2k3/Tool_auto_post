import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { SettingsResponse } from '@tap/shared'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SpacingInline } from './InlineSettings'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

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
  geminiModel: 'gemini-3.5-flash-lite',
}

describe('SpacingInline', () => {
  it('sửa giãn cách rồi rời ô thì tự lưu vào cài đặt', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      Response.json(
        init?.method === 'PUT'
          ? { ...settings, ...JSON.parse(String(init.body)) }
          : settings,
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const onChanged = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SpacingInline onChanged={onChanged} />
      </QueryClientProvider>,
    )
    const min = await screen.findByLabelText('Giãn cách tối thiểu (phút)')
    fireEvent.change(min, { target: { value: '5' } })
    fireEvent.blur(min)
    expect(await screen.findByText(/Đã lưu/)).toBeTruthy()
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')
    expect(JSON.parse(String(put?.[1]?.body))).toMatchObject({
      spacingMinMinutes: 5,
      spacingMaxMinutes: 8,
    })
    expect(onChanged).toHaveBeenCalled()
  })
})
