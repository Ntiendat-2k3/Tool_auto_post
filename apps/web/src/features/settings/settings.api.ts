import { useQuery } from '@tanstack/react-query'
import {
  captionAiStatusDto,
  type SettingsInput,
  type SettingsResponse,
  settingsResponseSchema,
} from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

export function fetchSettings(): Promise<SettingsResponse> {
  return http('/api/settings', { schema: settingsResponseSchema })
}

export function saveSettings(input: SettingsInput): Promise<SettingsResponse> {
  return http('/api/settings', {
    method: 'PUT',
    json: input,
    schema: settingsResponseSchema,
  })
}

export type SettingsPatch = Partial<SettingsInput>

/**
 * PUT /api/settings ghi đè mọi trường (thiếu thì về mặc định), nên đọc cài đặt
 * hiện tại rồi gửi lại đủ, chỉ đổi các trường trong `patch`. Bí mật chỉ có
 * chiều ghi: chỉ gửi khi `patch` có đặt (không gửi thì máy chủ giữ nguyên).
 */
export async function saveSettingsPatch(
  patch: SettingsPatch,
): Promise<SettingsResponse> {
  const { hasAppSecret, hasTelegramBot, hasGeminiApiKey, ...current } =
    await fetchSettings()
  return saveSettings({ ...current, ...patch })
}

const chatsSchema = z.array(z.object({ chatId: z.string(), title: z.string() }))
export type TelegramChat = z.infer<typeof chatsSchema>[number]

/** Các chat đã nhắn cho bot (bot phải nhận được ít nhất một tin trước). */
export function detectTelegramChats(botToken: string): Promise<TelegramChat[]> {
  return http('/api/telegram/detect-chat', {
    method: 'POST',
    json: { botToken },
    schema: chatsSchema,
  })
}

export function sendTelegramTest() {
  return http('/api/telegram/test', { method: 'POST' })
}
export function useCaptionAiStatus() {
  return useQuery({
    queryKey: ['settings', 'caption-ai'],
    queryFn: () =>
      http('/api/caption-ai/status', { schema: captionAiStatusDto }),
    staleTime: 0,
  })
}
export function testGeminiConnection() {
  return http('/api/caption-ai/test', {
    method: 'POST',
    schema: z.object({ ok: z.literal(true), model: z.string() }),
  })
}
