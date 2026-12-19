import type { SettingsResponse } from '@tap/shared'
import { Alert, Button, Input, Space } from 'antd'
import { useState } from 'react'
import { ApiError } from '../../../shared/lib/http'
import type { SettingsPatch, testGeminiConnection } from '../settings.api'

export function GeminiSettings({
  settings,
  onSave,
  onTest,
}: {
  settings: Pick<SettingsResponse, 'geminiModel' | 'hasGeminiApiKey'>
  onSave: (patch: SettingsPatch) => Promise<unknown>
  onTest: typeof testGeminiConnection
}) {
  const [key, setKey] = useState('')
  const [model, setModel] = useState(settings.geminiModel)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{
    type: 'success' | 'error'
    title: string
    unavailable?: boolean
  }>()
  const dirty = !!key.trim() || model.trim() !== settings.geminiModel
  async function submit(test: boolean) {
    setBusy(true)
    setNotice(undefined)
    try {
      if (test) {
        const result = await onTest()
        setNotice({
          type: 'success',
          title: `Kết nối thành công với ${result.model}`,
        })
      } else {
        await onSave({
          geminiModel: model.trim(),
          ...(key.trim() ? { geminiApiKey: key.trim() } : {}),
        })
        setKey('')
        setNotice({ type: 'success', title: 'Đã lưu cài đặt Gemini' })
      }
    } catch (error) {
      setNotice({
        type: 'error',
        unavailable:
          test &&
          error instanceof ApiError &&
          error.code === 'gemini_model_unavailable',
        title:
          test && error instanceof ApiError
            ? error.message
            : test
              ? 'Không kết nối được Gemini. Kiểm tra khóa và mô hình.'
              : 'Không lưu được cài đặt Gemini.',
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <label htmlFor="gemini-key">
        Gemini API Key
        <Input.Password
          id="gemini-key"
          autoComplete="new-password"
          disabled={busy}
          placeholder={settings.hasGeminiApiKey ? 'Đã lưu' : 'Nhập khóa API'}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <label htmlFor="gemini-model">
        Mô hình Gemini
        <Input
          id="gemini-model"
          disabled={busy}
          maxLength={80}
          value={model}
          onChange={(e) => setModel(e.target.value)}
        />
      </label>
      <Space wrap>
        <Button
          type="primary"
          disabled={busy || !model.trim()}
          onClick={() => submit(false)}
        >
          Lưu Gemini
        </Button>
        <Button disabled={busy || dirty} onClick={() => submit(true)}>
          Kiểm tra kết nối
        </Button>
      </Space>
      {dirty && 'Lưu thay đổi trước khi kiểm tra kết nối.'}
      <div>Kiểm tra kết nối sẽ tạo thử một câu ngắn, có thể tính phí API.</div>
      {notice && (
        <Alert
          type={notice.type}
          title={notice.title}
          action={
            notice.unavailable && model.trim() === 'gemini-2.5-flash' ? (
              <Button
                size="small"
                onClick={() => {
                  setModel('gemini-3.5-flash-lite')
                  setNotice(undefined)
                }}
              >
                Điền gemini-3.5-flash-lite
              </Button>
            ) : undefined
          }
        />
      )}
    </Space>
  )
}
