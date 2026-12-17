import {
  type ApplySinglePageBioBody,
  BIO_MAX_LENGTH,
  type BioBatchDto,
} from '@tap/shared'
import { Alert, Input, Modal, Progress, Radio } from 'antd'
import { useState } from 'react'
import { usePools } from '../../pools/pools.api'
import {
  applyBulkBio,
  applySinglePageBio,
  useBioBatch,
  useBioMutation,
} from '../pages.api'

export type BioTarget =
  | { scope: 'page'; pageId: string; name: string }
  | { scope: 'pages'; pageIds: string[] }
  | { scope: 'group'; groupId: string; name: string }

export const batchLabels = {
  queued: 'Chờ xử lý',
  running: 'Đang chạy',
  completed: 'Hoàn tất',
  undone: 'Đã xử lý hoàn tác',
}
const itemLabels = {
  pending: 'Đang chờ',
  succeeded: 'Thành công',
  failed: 'Thất bại',
  undone: 'Đã hoàn tác',
  undo_failed: 'Hoàn tác thất bại',
}

function progress(batch: BioBatchDto) {
  const active = batch.status === 'running' || batch.status === 'queued'
  const items = batch.items ?? []
  const undone = items.filter((i) => i.status === 'undone').length
  const undoFailed = items.filter((i) => i.status === 'undo_failed').length
  // Khi hoàn tác, doneCount vẫn giữ số trang áp dụng thành công cho đến khi mẻ kết thúc.
  if ((active && batch.doneCount > 0) || undone + undoFailed > 0) {
    const processed = undone + undoFailed
    const remaining = items.filter((i) => i.status === 'succeeded').length
    return {
      label:
        batch.status === 'queued'
          ? 'Chờ hoàn tác'
          : active
            ? 'Đang hoàn tác'
            : batchLabels.undone,
      processed,
      total: batch.items ? processed + remaining : batch.doneCount,
      failed: undoFailed,
      undone,
    }
  }
  const live = active && batch.items
  return {
    label: batchLabels[batch.status],
    processed: live
      ? live.filter((i) => i.status !== 'pending').length
      : batch.doneCount + batch.failedCount,
    total: batch.totalCount,
    failed: live
      ? live.filter((i) => i.status === 'failed').length
      : batch.failedCount,
    undone: batch.undoneCount,
  }
}

export function BioProgress({ batch }: { batch: BioBatchDto }) {
  const { label, processed, total, failed, undone } = progress(batch)
  return (
    <div aria-live="polite" style={{ overflowWrap: 'anywhere' }}>
      <strong>{label}</strong> · {processed}/{total} trang · {failed} lỗi ·{' '}
      {undone} đã hoàn tác
      <Progress
        percent={Math.round((100 * processed) / Math.max(1, total))}
        status={failed ? 'exception' : undefined}
      />
      {batch.items?.map((item) => (
        <div key={item.id} style={{ marginBlock: 12 }}>
          <b>{item.pageName}</b> · {itemLabels[item.status]}
          {item.errorMessage && <div role="alert">{item.errorMessage}</div>}
          <div style={{ whiteSpace: 'pre-wrap' }}>
            <span>
              {item.previousAbout === null
                ? 'Không đọc được'
                : item.previousAbout || 'Trống'}
            </span>{' '}
            → {item.nextAbout}
          </div>
        </div>
      ))}
    </div>
  )
}

function PoolPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (id: string) => void
}) {
  const pools = usePools()
  if (pools.error) return <Alert type="error" message={pools.error.message} />
  return (
    <select
      aria-label="Kho tiểu sử"
      style={{ width: '100%', padding: 8 }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Chọn kho tiểu sử để dùng lần lượt</option>
      {pools.data
        ?.filter((p) => p.kind === 'bio')
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </select>
  )
}

export function BioBatchModal({
  target,
  onClose,
}: {
  target: BioTarget
  onClose: () => void
}) {
  const [mode, setMode] = useState<ApplySinglePageBioBody['mode']>('single')
  const [about, setAbout] = useState('')
  const [poolId, setPoolId] = useState('')
  const apply = useBioMutation((body: ApplySinglePageBioBody) => {
    if (target.scope === 'page') return applySinglePageBio(target.pageId, body)
    if (target.scope === 'group')
      return applyBulkBio({ ...body, scope: 'group', groupId: target.groupId })
    return applyBulkBio({ ...body, ...target })
  })
  const detail = useBioBatch(apply.data?.id)
  const batch = detail.data ?? apply.data
  const disabled =
    mode === 'single' ? !about.trim() || about.length > BIO_MAX_LENGTH : !poolId
  const label =
    target.scope === 'pages'
      ? `${target.pageIds.length} trang`
      : target.scope === 'group'
        ? `Nhóm ${target.name}`
        : target.name
  const error = apply.error ?? detail.error
  return (
    <Modal
      open
      title={`Đổi tiểu sử · ${label}`}
      onCancel={onClose}
      okText="Áp dụng"
      cancelText="Đóng"
      footer={batch ? null : undefined}
      confirmLoading={apply.isPending}
      okButtonProps={{ disabled }}
      onOk={() =>
        apply.mutate(mode === 'single' ? { mode, about } : { mode, poolId })
      }
    >
      {error && <Alert type="error" message={error.message} />}
      {batch ? (
        <BioProgress batch={batch} />
      ) : (
        <>
          <Radio.Group
            style={{ marginBlock: 14 }}
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            options={[
              { label: 'Nhập trực tiếp', value: 'single' },
              { label: 'Chọn kho', value: 'pool' },
            ]}
          />
          {mode === 'single' ? (
            <>
              <Input.TextArea
                aria-label="Tiểu sử"
                rows={4}
                placeholder="Hỗ trợ Spintax, ví dụ {Chào|Xin chào} bạn"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                status={about.length > BIO_MAX_LENGTH ? 'error' : undefined}
              />
              <div>
                {about.length}/{BIO_MAX_LENGTH}
              </div>
            </>
          ) : (
            <PoolPicker value={poolId} onChange={setPoolId} />
          )}
        </>
      )}
    </Modal>
  )
}
