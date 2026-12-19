import { Alert, Button } from 'antd'
import { usePalette } from '../../../shared/ui/atoms/design'
import { useInbox, useInboxActions } from '../inbox.api'
import { InboxOverview } from './InboxOverview'

export function InboxPanel() {
  const p = usePalette()
  const inbox = useInbox()
  const { sync, open, changeDir } = useInboxActions()
  // Chỉ báo kết quả của thao tác gần nhất.
  const mutations = [open, sync, changeDir]
  const fresh = () => {
    for (const x of mutations) if (!x.isPending) x.reset()
  }
  const actionError = mutations.find((x) => x.error)?.error ?? null
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {actionError && (
        <Alert type="error" showIcon title={actionError.message} />
      )}
      {changeDir.isSuccess && (
        <Alert
          type="success"
          showIcon
          title={`Đã đổi thư mục nhập sang ${changeDir.data.inboxDir} và tạo các thư mục con.`}
          description="Bộ theo dõi file chuyển sang thư mục mới trong vòng 5 phút; file thả vào trước đó sẽ được nhập ở lần quét kế tiếp."
        />
      )}
      {inbox.isError ? (
        <Alert
          type="error"
          showIcon
          title="Không tải được thư mục nhập"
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
