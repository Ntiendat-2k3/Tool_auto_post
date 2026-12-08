import { createFileRoute } from '@tanstack/react-router'
import { Alert, Button } from 'antd'
import { useInbox, useInboxActions } from '../features/inbox/inbox.api'
import { InboxOverview } from '../features/inbox/ui/InboxOverview'
import { Accent, PageHeader, usePalette } from '../shared/ui/atoms/design'

export const Route = createFileRoute('/thu-muc-nhap')({
  component: InboxPage,
})

function InboxPage() {
  const p = usePalette()
  const inbox = useInbox()
  const { sync, open, changeDir } = useInboxActions()
  const actionError = open.error ?? sync.error ?? changeDir.error
  const pending = inbox.data?.folders.reduce((n, f) => n + f.pendingFiles, 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHeader
        eyebrow={
          inbox.data
            ? `06 · ${inbox.data.folders.length} thư mục · ${pending} file đang chờ`
            : '06'
        }
        title={
          <>
            Thư mục nhập<Accent>.</Accent>
          </>
        }
      />
      {actionError && (
        <Alert type="error" showIcon message={actionError.message} />
      )}
      {inbox.isError ? (
        <Alert
          type="error"
          showIcon
          message={`Không tải được thư mục nhập: ${inbox.error.message}`}
          action={
            <Button
              size="small"
              shape="round"
              onClick={() => void inbox.refetch()}
            >
              Thử lại
            </Button>
          }
        />
      ) : inbox.data ? (
        <InboxOverview
          data={inbox.data}
          opening={open.isPending}
          syncing={sync.isPending}
          changingDir={changeDir.isPending}
          onOpen={() => open.mutate()}
          onSync={() => sync.mutate()}
          onChangeDir={(dir) => changeDir.mutateAsync(dir)}
        />
      ) : (
        <div style={{ color: p.muted }}>Đang tải...</div>
      )}
    </div>
  )
}
