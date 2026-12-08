import { createFileRoute } from '@tanstack/react-router'
import { MetaAppGuide } from '../features/settings/ui/MetaAppGuide'
import { SettingsForm } from '../features/settings/ui/SettingsForm'

export const Route = createFileRoute('/cai-dat')({
  component: SettingsPage,
})

function SettingsPage() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <h1
        style={{
          margin: 0,
          fontSize: 48,
          lineHeight: 1,
          letterSpacing: '-0.04em',
          fontWeight: 800,
        }}
      >
        Cài đặt
      </h1>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 40 }}>
        <div style={{ flex: '1 1 380px', maxWidth: 520 }}>
          <SettingsForm />
        </div>
        <div style={{ flex: '1 1 380px', maxWidth: 520 }}>
          <MetaAppGuide />
        </div>
      </div>
    </div>
  )
}
