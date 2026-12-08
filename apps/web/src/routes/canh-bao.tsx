import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Alert, Button } from 'antd'
import {
  fixRoute,
  useAlertActions,
  useAlertHistory,
  useOpenAlerts,
} from '../features/alerts/alerts.api'
import { AlertList } from '../features/alerts/ui/AlertList'
import {
  Accent,
  PageHeader,
  pillStyle,
  usePalette,
} from '../shared/ui/atoms/design'

export const Route = createFileRoute('/canh-bao')({
  component: AlertsPage,
})

function AlertsPage() {
  const p = usePalette()
  const navigate = useNavigate()
  const open = useOpenAlerts()
  const history = useAlertHistory()
  const { dismiss, run } = useAlertActions()
  // Chỉ báo lỗi của thao tác gần nhất.
  const fresh = () => {
    for (const x of [dismiss, run]) if (!x.isPending) x.reset()
  }
  const actionError = (dismiss.error ?? run.error)?.message

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHeader
        eyebrow={
          open.data
            ? `07 · ${open.data.length} cảnh báo đang có · kiểm tra mỗi 10 phút`
            : '07'
        }
        title={
          <>
            Cảnh báo<Accent>.</Accent>
          </>
        }
        actions={
          <button
            type="button"
            disabled={run.isPending}
            onClick={() => {
              fresh()
              run.mutate()
            }}
            style={{
              ...pillStyle(p, 'primary'),
              fontFamily: 'inherit',
              opacity: run.isPending ? 0.6 : 1,
            }}
          >
            {run.isPending ? 'Đang kiểm tra...' : 'Kiểm tra lại ngay'}
          </button>
        }
      />
      {actionError && <Alert type="error" showIcon message={actionError} />}
      {open.isError ? (
        <Alert
          type="error"
          showIcon
          message={`Không tải được cảnh báo: ${open.error.message}`}
          action={
            <Button
              size="small"
              shape="round"
              onClick={() => void open.refetch()}
            >
              Thử lại
            </Button>
          }
        />
      ) : open.data ? (
        <AlertList
          open={open.data}
          history={history.data}
          historyError={
            history.isError
              ? `Không tải được lịch sử: ${history.error.message}`
              : null
          }
          dismissingId={dismiss.isPending ? (dismiss.variables ?? null) : null}
          onDismiss={(id) => {
            fresh()
            dismiss.mutate(id)
          }}
          onGoFix={(path) => void navigate({ to: fixRoute(path) })}
        />
      ) : (
        <div style={{ color: p.muted }}>Đang tải...</div>
      )}
    </div>
  )
}
