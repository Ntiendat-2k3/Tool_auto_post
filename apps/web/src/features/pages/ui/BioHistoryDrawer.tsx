import { Alert, Button, Drawer, Popconfirm, Spin } from 'antd'
import { useState } from 'react'
import {
  undoBioBatch,
  useBioBatch,
  useBioBatches,
  useBioMutation,
} from '../pages.api'
import { BioProgress, batchLabels } from './BioBatchModal'

function HistoryDetail({ id }: { id: string }) {
  const detail = useBioBatch(id)
  const undo = useBioMutation(undoBioBatch)
  const batch = detail.data
  const error = detail.error ?? undo.error
  return (
    <>
      {error && <Alert type="error" message={error.message} />}
      {detail.isLoading && <Spin />}
      {batch && <BioProgress batch={batch} />}
      {batch?.status === 'completed' &&
        batch.items?.some((i) => i.status === 'succeeded') && (
          <Popconfirm
            title="Hoàn tác cả mẻ?"
            description="Hoàn tác có thể ghi đè các chỉnh sửa mới sau khi áp dụng. Trang không đọc được tiểu sử cũ sẽ được bỏ qua. Tiểu sử cũ trống sẽ xoá nội dung hiện tại."
            okText="Xác nhận"
            cancelText="Huỷ"
            onConfirm={() => undo.mutate(id)}
          >
            <Button loading={undo.isPending} danger>
              Hoàn tác cả mẻ
            </Button>
          </Popconfirm>
        )}
    </>
  )
}
export function BioHistoryDrawer({ onClose }: { onClose: () => void }) {
  const list = useBioBatches()
  const [id, setId] = useState<string>()
  return (
    <Drawer open title="Lịch sử Bio / Hoàn tác" onClose={onClose}>
      {list.error && <Alert type="error" message={list.error.message} />}
      {list.isLoading && <Spin />}
      {list.data?.length === 0 && 'Chưa có mẻ nào'}
      <div style={{ maxHeight: '35vh', overflow: 'auto', marginBottom: 16 }}>
        {list.data?.map((b) => (
          <Button
            block
            key={b.id}
            type={id === b.id ? 'primary' : 'text'}
            onClick={() => setId(b.id)}
            style={{ height: 'auto', whiteSpace: 'normal' }}
          >
            {new Date(b.createdAt).toLocaleString('vi-VN')} · {b.totalCount}{' '}
            trang · {batchLabels[b.status]}
          </Button>
        ))}
      </div>
      {id && <HistoryDetail key={id} id={id} />}
    </Drawer>
  )
}
