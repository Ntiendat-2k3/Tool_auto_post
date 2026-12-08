import type { SettingsResponse } from '@tap/shared'
import { Alert, Input } from 'antd'
import { type ReactNode, useState } from 'react'
import type { Palette } from '../../../app/theme'
import {
  Choice,
  ChoiceGroup,
  pillStyle,
  SwitchRow,
  usePalette,
} from '../../../shared/ui/atoms/design'
import type { SettingsPatch, TelegramChat } from '../settings.api'

type Notice = { type: 'success' | 'error' | 'info'; text: string }

function errText(e: unknown): string {
  return e instanceof Error ? e.message : 'Có lỗi xảy ra'
}

function Step({
  n,
  title,
  children,
}: {
  n: number
  title: string
  children: ReactNode
}) {
  const p = usePalette()
  return (
    <div style={{ display: 'flex', gap: 16 }}>
      <span
        aria-hidden="true"
        style={{
          flex: 'none',
          width: 30,
          height: 30,
          borderRadius: 15,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 13,
          fontWeight: 800,
          background: p.chip,
          color: p.text,
        }}
      >
        {n}
      </span>
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 700, paddingTop: 4 }}>
          {title}
        </div>
        {children}
      </div>
    </div>
  )
}

function chipStyle(p: Palette, on: boolean) {
  return {
    minHeight: 40,
    padding: '0 16px',
    borderRadius: 999,
    fontSize: 14,
    fontWeight: 600,
    border: `1px solid ${on ? p.accent : p.lineStrong}`,
    background: on ? p.accent : 'transparent',
    color: on ? p.onAccent : p.text,
  }
}

/**
 * Nối Telegram theo ba bước: dán Bot Token → tự lấy Chat ID (chọn chat là lưu
 * luôn token + chat) → gửi thử. Token chỉ có chiều ghi nên không hiện lại.
 */
export function TelegramSettings({
  settings,
  onDetect,
  onSave,
  onTest,
}: {
  settings: SettingsResponse
  onDetect: (botToken: string) => Promise<TelegramChat[]>
  onSave: (patch: SettingsPatch) => Promise<unknown>
  onTest: () => Promise<unknown>
}) {
  const p = usePalette()
  const [token, setToken] = useState('')
  const [chats, setChats] = useState<TelegramChat[] | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [busy, setBusy] = useState<'detect' | 'save' | 'test' | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const savedChat = settings.hasTelegramBot
    ? settings.telegramChatId
    : undefined
  const canTest = Boolean(savedChat) && busy === null

  const choose = async (chat: TelegramChat, botToken: string) => {
    setChosen(chat.chatId)
    setBusy('save')
    try {
      await onSave({ telegramBotToken: botToken, telegramChatId: chat.chatId })
      setNotice({
        type: 'success',
        text: `Đã lưu Bot Token và chat "${chat.title}". Bấm Gửi thử để kiểm tra.`,
      })
    } catch (e) {
      setChosen(null)
      setNotice({ type: 'error', text: errText(e) })
    } finally {
      setBusy(null)
    }
  }

  const detect = async () => {
    const botToken = token.trim()
    if (!botToken) return
    setNotice(null)
    setBusy('detect')
    let found: TelegramChat[]
    try {
      found = await onDetect(botToken)
    } catch (e) {
      setBusy(null)
      setNotice({ type: 'error', text: errText(e) })
      return
    }
    setBusy(null)
    setChats(found)
    setChosen(null)
    const only = found.length === 1 ? found[0] : undefined
    if (only) await choose(only, botToken)
    else if (found.length === 0)
      setNotice({
        type: 'info',
        text: 'Chưa thấy chat nào. Nhắn một tin bất kỳ cho bot (hoặc thêm bot vào nhóm rồi nhắn), sau đó bấm lại.',
      })
  }

  const test = async () => {
    setNotice(null)
    setBusy('test')
    try {
      await onTest()
      setNotice({ type: 'success', text: 'Đã gửi tin thử, xem Telegram nhé.' })
    } catch (e) {
      setNotice({ type: 'error', text: errText(e) })
    } finally {
      setBusy(null)
    }
  }

  const toggleSummary = async (v: boolean) => {
    setNotice(null)
    setBusy('save')
    try {
      await onSave({ telegramDailySummary: v })
    } catch (e) {
      setNotice({ type: 'error', text: errText(e) })
    } finally {
      setBusy(null)
    }
  }

  const btn = (enabled: boolean, variant: 'primary' | 'outline') => ({
    ...pillStyle(p, variant, 42),
    fontFamily: 'inherit',
    alignSelf: 'flex-start' as const,
    opacity: enabled ? 1 : 0.5,
    cursor: enabled ? 'pointer' : 'not-allowed',
  })
  const chosenChat = chats?.find((c) => c.chatId === chosen)
  const canDetect = token.trim() !== '' && busy === null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <Step n={1} title="Dán Bot Token">
        <span style={{ fontSize: 13, color: p.muted, lineHeight: 1.5 }}>
          Tạo bot bằng @BotFather trên Telegram rồi dán token vào đây.
        </span>
        <Input.Password
          aria-label="Bot Token"
          autoComplete="new-password"
          size="large"
          value={token}
          placeholder={
            settings.hasTelegramBot
              ? 'Đã lưu (dán token mới để đổi)'
              : '123456:ABC...'
          }
          onChange={(e) => setToken(e.target.value)}
        />
      </Step>

      <Step n={2} title="Lấy Chat ID">
        <button
          type="button"
          disabled={!canDetect}
          onClick={() => void detect()}
          style={btn(canDetect, 'outline')}
        >
          {busy === 'detect' ? 'Đang lấy...' : 'Tự lấy Chat ID'}
        </button>
        {chats && chats.length > 1 && (
          <ChoiceGroup label="Chọn chat nhận tin">
            {chats.map((c) => (
              <Choice
                key={c.chatId}
                type="radio"
                name="telegram-chat"
                checked={chosen === c.chatId}
                onChange={() => void choose(c, token.trim())}
                style={chipStyle(p, chosen === c.chatId)}
              >
                {c.title}
              </Choice>
            ))}
          </ChoiceGroup>
        )}
        <span style={{ fontSize: 13, color: p.muted }}>
          {chosenChat
            ? `Đã chọn: ${chosenChat.title} (${chosenChat.chatId})`
            : savedChat
              ? `Chat đang dùng: ${savedChat}`
              : 'Chưa có Chat ID.'}
        </span>
      </Step>

      <Step n={3} title="Gửi thử">
        <button
          type="button"
          disabled={!canTest}
          onClick={() => void test()}
          style={btn(canTest, 'primary')}
        >
          {busy === 'test' ? 'Đang gửi...' : 'Gửi thử'}
        </button>
      </Step>

      {notice && <Alert type={notice.type} showIcon message={notice.text} />}

      <SwitchRow
        label="Tóm tắt hằng ngày lúc 21:00"
        hint="Số bài đã đăng, lỗi và cảnh báo trong ngày"
        checked={settings.telegramDailySummary}
        onChange={(v) => void toggleSummary(v)}
      />
    </div>
  )
}
