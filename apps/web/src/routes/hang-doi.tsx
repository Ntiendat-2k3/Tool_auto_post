import { createFileRoute } from '@tanstack/react-router'
import { PALETTE } from '../app/theme'
import { useThemeMode } from '../app/theme-mode'
import { QueueTable } from '../features/queue/ui/QueueTable'

export const Route = createFileRoute('/hang-doi')({
  component: QueuePage,
})

function QueuePage() {
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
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
        Hàng đợi<span style={{ color: p.accentText }}>.</span>
      </h1>
      <QueueTable />
    </div>
  )
}
