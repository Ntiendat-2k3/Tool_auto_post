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
  // Chỉ báo kết quả của thao tác gần nhất.
  const mutations = [open, sync, changeDir]
  const fresh = () => {
    for (const x of mutations) if (!x.isPending) x.reset()
  }
  const actionError = mutations.find((x) => x.error)?.error ?? null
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
      {changeDir.isSuccess && (
        <Alert
          type="success"
          showIcon
          message={`Đã đổi thư mục nhập sang ${changeDir.data.inboxDir} và tạo các thư mục con.`}
          description="Bộ theo dõi file chuyển sang thư mục mới trong vòng 5 phút; file thả vào trước đó sẽ được nhập ở lần quét kế tiếp."
        />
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
          onOpen={() => {
            fresh()
            open.mutate()
          }}
          onSync={() => {
            fresh()
            sync.mutate()
          }}
          onChangeDir={(dir) => {
            fresh()
            return changeDir.mutateAsync(dir)
          }}
        />
      ) : (
        <div style={{ color: p.muted }}>Đang tải...</div>
      )}
    </div>
  )
}
