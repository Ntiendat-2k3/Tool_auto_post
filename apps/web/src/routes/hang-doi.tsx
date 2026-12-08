import { createFileRoute } from '@tanstack/react-router'
import { usePages } from '../features/pages/use-pages'
import { QueueTable } from '../features/queue/ui/QueueTable'
import { Accent, PageHeader, PillLink } from '../shared/ui/atoms/design'

export const Route = createFileRoute('/hang-doi')({
  component: QueuePage,
})

function QueuePage() {
  const pages = usePages()
  const n = pages.data?.length
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHeader
        eyebrow={n === undefined ? 'Mọi bài đăng' : `Mọi bài đăng · ${n} trang`}
        title={
          <>
            Hàng đợi<Accent>.</Accent>
          </>
        }
        actions={<PillLink to="/soan-bai">+ Soạn bài</PillLink>}
      />
      <QueueTable />
    </div>
  )
}
