import { createFileRoute } from '@tanstack/react-router'
import type { SettingsResponse } from '@tap/shared'
import { Alert, Button } from 'antd'
import { type ReactNode, useState } from 'react'
import {
  detectTelegramChats,
  type SettingsPatch,
  sendTelegramTest,
  testGeminiConnection,
} from '../features/settings/settings.api'
import { CleanupSettings } from '../features/settings/ui/CleanupSettings'
import { GeminiSettings } from '../features/settings/ui/GeminiSettings'
import { MetaAppGuide } from '../features/settings/ui/MetaAppGuide'
import { SchedulingDefaults } from '../features/settings/ui/SchedulingDefaults'
import { SettingsForm } from '../features/settings/ui/SettingsForm'
import { TelegramSettings } from '../features/settings/ui/TelegramSettings'
import { useSaveSettings, useSettings } from '../features/settings/use-settings'
import {
  Accent,
  PageHeader,
  panelStyle,
  SectionTitle,
  Segmented,
  usePalette,
} from '../shared/ui/atoms/design'

export const Route = createFileRoute('/cai-dat')({
  component: SettingsPage,
})

type CaptionSource = SettingsResponse['inboxCaptionSource']

function Panel({
  title,
  hint,
  children,
  wide = false,
}: {
  title: string
  hint?: string
  children: ReactNode
  wide?: boolean
}) {
  const p = usePalette()
  return (
    <section
      aria-label={title}
      style={{
        ...panelStyle(p),
        flex: wide ? '1 1 100%' : '1 1 420px',
        minWidth: 0,
      }}
    >
      <SectionTitle>{title}</SectionTitle>
      {hint && (
        <p
          style={{
            margin: '-6px 0 20px',
            fontSize: 14,
            color: p.muted,
            lineHeight: 1.5,
          }}
        >
          {hint}
        </p>
      )}
      {children}
    </section>
  )
}

function SettingsPage() {
  const p = usePalette()
  const settings = useSettings()
  const save = useSaveSettings()
  const onSave = (patch: SettingsPatch) => save.mutateAsync(patch)
  const s = settings.data
  const [captionError, setCaptionError] = useState<string | null>(null)
  const changeCaption = async (v: CaptionSource) => {
    setCaptionError(null)
    try {
      await onSave({ inboxCaptionSource: v })
    } catch (e) {
      setCaptionError(e instanceof Error ? e.message : 'Có lỗi xảy ra')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHeader
        eyebrow="07"
        title={
          <>
            Cài đặt<Accent>.</Accent>
          </>
        }
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
        <Panel title="Meta App" wide>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 40 }}>
            <div style={{ flex: '1 1 380px', maxWidth: 520 }}>
              <SettingsForm />
            </div>
            <div style={{ flex: '1 1 380px', maxWidth: 520 }}>
              <MetaAppGuide />
            </div>
          </div>
        </Panel>
        {settings.isError ? (
          <Alert
            type="error"
            showIcon
            style={{ flex: '1 1 100%' }}
            message={`Không tải được cài đặt: ${settings.error.message}`}
            action={
              <Button
                size="small"
                shape="round"
                onClick={() => void settings.refetch()}
              >
                Thử lại
              </Button>
            }
          />
        ) : s ? (
          <>
            <Panel
              title="Telegram"
              hint="Báo về điện thoại khi có cảnh báo nặng, bài lỗi hay token trang hỏng."
            >
              <TelegramSettings
                settings={s}
                onDetect={detectTelegramChats}
                onSave={onSave}
                onTest={sendTelegramTest}
              />
            </Panel>
            <Panel title="Gemini AI">
              <GeminiSettings
                settings={s}
                onSave={onSave}
                onTest={testGeminiConnection}
              />
            </Panel>
            <Panel title="Lịch mặc định">
              <SchedulingDefaults settings={s} onSave={onSave} />
            </Panel>
            <Panel
              title="Dọn file"
              hint="File ảnh/video của bài đã đăng chiếm chỗ trên ổ đĩa."
            >
              <CleanupSettings settings={s} onSave={onSave} />
            </Panel>
            <Panel
              title="Thư mục nhập"
              hint="Tùy chọn này áp dụng cho ảnh. Video dùng caption từ Gemini hoặc tên file khi AI không tạo được caption."
            >
              <CaptionSource
                value={s.inboxCaptionSource}
                busy={save.isPending}
                onChange={(v) => void changeCaption(v)}
              />
              {captionError && (
                <Alert
                  type="error"
                  showIcon
                  style={{ marginTop: 16 }}
                  message={captionError}
                />
              )}
            </Panel>
          </>
        ) : (
          <div style={{ color: p.muted }}>Đang tải cài đặt...</div>
        )}
      </div>
    </div>
  )
}

function CaptionSource({
  value,
  busy,
  onChange,
}: {
  value: CaptionSource
  busy: boolean
  onChange: (v: CaptionSource) => void
}) {
  return (
    <Segmented<CaptionSource>
      label="Nguồn caption"
      stretch
      value={value}
      onChange={(v) => {
        if (!busy) onChange(v)
      }}
      options={[
        { value: 'pool_then_filename', label: 'Kho caption, hết thì tên file' },
        { value: 'filename', label: 'Tên file' },
        { value: 'empty', label: 'Để trống' },
      ]}
    />
  )
}
