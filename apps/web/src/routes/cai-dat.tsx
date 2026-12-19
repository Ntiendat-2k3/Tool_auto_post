import { createFileRoute } from '@tanstack/react-router'
import { Alert, Button } from 'antd'
import type { ReactNode } from 'react'
import {
  detectTelegramChats,
  type SettingsPatch,
  sendTelegramTest,
  testGeminiConnection,
} from '../features/settings/settings.api'
import { CleanupSettings } from '../features/settings/ui/CleanupSettings'
import { GeminiSettings } from '../features/settings/ui/GeminiSettings'
import { MetaAppGuide } from '../features/settings/ui/MetaAppGuide'
import { PacingSettings } from '../features/settings/ui/PacingSettings'
import { PostingSettings } from '../features/settings/ui/PostingSettings'
import { SettingsForm } from '../features/settings/ui/SettingsForm'
import { TelegramSettings } from '../features/settings/ui/TelegramSettings'
import { useSaveSettings, useSettings } from '../features/settings/use-settings'
import {
  Accent,
  PageHeader,
  panelStyle,
  SectionTitle,
  usePalette,
} from '../shared/ui/atoms/design'

export const Route = createFileRoute('/cai-dat')({
  component: SettingsPage,
})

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

function SubSection({
  title,
  note,
  children,
}: {
  title: string
  note: string
  children: ReactNode
}) {
  const p = usePalette()
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        flex: '1 1 320px',
        minWidth: 0,
      }}
    >
      <div>
        <div style={{ fontSize: 16, fontWeight: 700 }}>{title}</div>
        <div style={{ fontSize: 12, color: p.dim, marginTop: 2 }}>{note}</div>
      </div>
      {children}
    </div>
  )
}

function SettingsPage() {
  const p = usePalette()
  const settings = useSettings()
  const save = useSaveSettings()
  const onSave = (patch: SettingsPatch) => save.mutateAsync(patch)
  const s = settings.data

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
            <Panel title="Vận hành">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '28px 48px',
                }}
              >
                <SubSection
                  title="Bài lỡ giờ khi máy tắt"
                  note="Giờ đăng chỉnh ở Fanpage, giãn cách nhiều trang ở Soạn bài."
                >
                  <PostingSettings settings={s} onSave={onSave} />
                </SubSection>
                <SubSection
                  title="Lịch đăng tự nhiên"
                  note="Giúp giờ đăng của các trang không đều tăm tắp và không dồn sát nhau."
                >
                  <PacingSettings settings={s} onSave={onSave} />
                </SubSection>
                <SubSection
                  title="Dọn file đã đăng"
                  note="File ảnh/video của bài đã đăng chiếm chỗ trên ổ đĩa."
                >
                  <CleanupSettings settings={s} onSave={onSave} />
                </SubSection>
              </div>
            </Panel>
          </>
        ) : (
          <div style={{ color: p.muted }}>Đang tải cài đặt...</div>
        )}
      </div>
    </div>
  )
}
