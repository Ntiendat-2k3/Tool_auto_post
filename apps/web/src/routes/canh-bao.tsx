import { createFileRoute } from '@tanstack/react-router'
import { Accent, PageHeader, usePalette } from '../shared/ui/atoms/design'

// Tạm thời: Task 15 thay bằng màn Cảnh báo đầy đủ.
export const Route = createFileRoute('/canh-bao')({
  component: AlertsPage,
})

function AlertsPage() {
  const p = usePalette()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHeader
        eyebrow="07"
        title={
          <>
            Cảnh báo<Accent>.</Accent>
          </>
        }
      />
      <div style={{ color: p.muted }}>
        Màn hình cảnh báo đang được xây dựng.
      </div>
    </div>
  )
}
