import { TARGET_STATUSES, type TargetDto, type TargetStatus } from '@tap/shared'
import { Alert, Button, Modal, message, Select } from 'antd'
import { useState } from 'react'
import { PALETTE } from '../../../app/theme'
import { useThemeMode } from '../../../app/theme-mode'
import { formatVn } from '../../../shared/lib/time'
import { TargetStatusBadge } from '../../../shared/ui/molecules/TargetStatusBadge'
import { usePages } from '../../pages/use-pages'
import {
  allowedActions,
  STATUS_LABEL,
  type TargetAction,
} from '../target-actions'
import { useTargetMutations, useTargets } from '../use-queue'
import { EditTargetModal } from './EditTargetModal'
import { RescheduleModal } from './RescheduleModal'

const ACTION_LABEL: Record<TargetAction, string> = {
  edit: 'Sửa',
  reschedule: 'Đổi giờ',
  cancel: 'Hủy',
  retry: 'Thử lại',
  open: 'Mở bài',
}

const UNKNOWN_OUTCOME_CODE = 'unknown_outcome'

type Dialog =
  | { kind: 'edit'; target: TargetDto }
  | { kind: 'reschedule'; target: TargetDto }
  | { kind: 'retryAt'; target: TargetDto }

export function QueueTable() {
  const { mode } = useThemeMode()
  const p = PALETTE[mode]
  const [pageId, setPageId] = useState<string | undefined>()
  const [status, setStatus] = useState<TargetStatus | undefined>()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const pages = usePages()
  // Đếm theo danh sách đã tải (lọc trang), lọc trạng thái ở client.
  const query = useTargets({ pageId })
  const { cancel, retry, update } = useTargetMutations()

  const all = query.data ?? []
  const counts = new Map<TargetStatus, number>()
  for (const t of all) counts.set(t.status, (counts.get(t.status) ?? 0) + 1)
  const rows = status ? all.filter((t) => t.status === status) : all

  const run = async (job: Promise<unknown>, ok: string) => {
    try {
      await job
      message.success(ok)
      setDialog(null)
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Có lỗi xảy ra')
    }
  }

  // Target có thể đã lên trang: hỏi xác nhận trước khi cho đăng lại.
  const confirmUnknown = (t: TargetDto, go: () => void) => {
    if (t.errorCode !== UNKNOWN_OUTCOME_CODE) return go()
    Modal.confirm({
      title:
        'Bài này có thể đã lên trang. Hãy kiểm tra trên trang trước khi thử lại. Vẫn thử lại?',
      okText: 'Vẫn thử lại',
      cancelText: 'Đóng',
      okButtonProps: { shape: 'round' },
      cancelButtonProps: { shape: 'round' },
      onOk: go,
    })
  }

  const act = (t: TargetDto, a: TargetAction) => {
    if (a === 'edit') setDialog({ kind: 'edit', target: t })
    else if (a === 'reschedule') setDialog({ kind: 'reschedule', target: t })
    else if (a === 'retry')
      confirmUnknown(
        t,
        () => void run(retry.mutateAsync({ id: t.id }), 'Đã đưa vào hàng đợi'),
      )
    else if (a === 'cancel')
      Modal.confirm({
        title: 'Hủy bài này?',
        okText: 'Hủy bài',
        cancelText: 'Đóng',
        okButtonProps: { shape: 'round', danger: true },
        cancelButtonProps: { shape: 'round' },
        onOk: () => run(cancel.mutateAsync(t.id), 'Đã hủy bài'),
      })
  }

  const filterBtn = (
    key: TargetStatus | undefined,
    label: string,
    n: number,
  ) => {
    const on = status === key
    return (
      <Button
        key={key ?? 'all'}
        shape="round"
        type={on ? 'primary' : 'default'}
        onClick={() => setStatus(key)}
      >
        {label} ({n})
      </Button>
    )
  }

  const th = {
    textAlign: 'left' as const,
    padding: '8px 12px 8px 0',
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '.12em',
    textTransform: 'uppercase' as const,
    color: p.dim,
    borderBottom: `1px solid ${p.lineStrong}`,
  }
  const td = {
    padding: '14px 12px 14px 0',
    verticalAlign: 'top' as const,
    borderBottom: `1px solid ${p.rowLine}`,
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {filterBtn(undefined, 'Tất cả', all.length)}
        {TARGET_STATUSES.map((s) =>
          filterBtn(s, STATUS_LABEL[s], counts.get(s) ?? 0),
        )}
      </div>
      <Select
        allowClear
        placeholder="Tất cả trang"
        aria-label="Lọc theo trang"
        style={{ width: 280 }}
        value={pageId}
        onChange={(v) => setPageId(v)}
        options={(pages.data ?? []).map((x) => ({
          value: x.id,
          label: x.name,
        }))}
      />
      {query.isError && (
        <Alert type="error" showIcon message={query.error.message} />
      )}
      {query.data && rows.length === 0 ? (
        <div style={{ color: p.muted }}>Không có bài nào.</div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>Trang</th>
              <th style={th}>Giờ đăng</th>
              <th style={th}>Nội dung</th>
              <th style={th}>Trạng thái</th>
              <th style={th}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const actions = allowedActions(t.status)
              return (
                <tr key={t.id}>
                  <td style={{ ...td, fontWeight: 600 }}>{t.pageName}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    {formatVn(t.scheduledAt)}
                  </td>
                  <td style={{ ...td, whiteSpace: 'pre-wrap', maxWidth: 420 }}>
                    {t.renderedContent}
                    {t.errorMessage && (
                      <div
                        style={{ color: p.rose, marginTop: 6, fontSize: 13 }}
                      >
                        {t.errorMessage}
                      </div>
                    )}
                    {t.commentWarning && (
                      <div
                        style={{ color: p.amber, marginTop: 6, fontSize: 13 }}
                      >
                        {t.commentWarning}
                      </div>
                    )}
                  </td>
                  <td style={td}>
                    <TargetStatusBadge
                      status={t.status}
                      label={STATUS_LABEL[t.status]}
                    />
                  </td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {actions.map((a) => {
                        if (a === 'open') {
                          return t.permalink ? (
                            <Button
                              key={a}
                              shape="round"
                              size="small"
                              href={t.permalink}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {ACTION_LABEL[a]}
                            </Button>
                          ) : null
                        }
                        return (
                          <Button
                            key={a}
                            shape="round"
                            size="small"
                            danger={a === 'cancel'}
                            onClick={() => act(t, a)}
                          >
                            {ACTION_LABEL[a]}
                          </Button>
                        )
                      })}
                      {actions.includes('retry') && (
                        <Button
                          shape="round"
                          size="small"
                          onClick={() =>
                            confirmUnknown(t, () =>
                              setDialog({ kind: 'retryAt', target: t }),
                            )
                          }
                        >
                          Thử lại lúc...
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {dialog?.kind === 'edit' && (
        <EditTargetModal
          key={dialog.target.id}
          target={dialog.target}
          busy={update.isPending}
          onClose={() => setDialog(null)}
          onSave={(body) =>
            void run(
              update.mutateAsync({ id: dialog.target.id, body }),
              'Đã lưu bài',
            )
          }
        />
      )}
      {dialog && dialog.kind !== 'edit' && (
        <RescheduleModal
          key={`${dialog.kind}-${dialog.target.id}`}
          open
          title={dialog.kind === 'retryAt' ? 'Thử lại lúc' : 'Đổi giờ đăng'}
          initialIso={dialog.target.scheduledAt}
          busy={update.isPending || retry.isPending}
          onClose={() => setDialog(null)}
          onSubmit={(iso) =>
            void (dialog.kind === 'retryAt'
              ? run(
                  retry.mutateAsync({ id: dialog.target.id, at: iso }),
                  'Đã hẹn thử lại',
                )
              : run(
                  update.mutateAsync({
                    id: dialog.target.id,
                    body: { scheduledAt: iso },
                  }),
                  'Đã đổi giờ đăng',
                ))
          }
        />
      )}
    </div>
  )
}
