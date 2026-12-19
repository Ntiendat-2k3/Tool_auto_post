import { Modal, message } from 'antd'
import { type ReactNode, useState } from 'react'

export function RemoveItemsModal({
  items,
  noun,
  children,
  skipReason,
  onRemove,
  onClose,
}: {
  items: { id: string; name: string }[]
  noun: string
  children: ReactNode
  skipReason: string
  onRemove: (ids: string[]) => Promise<{ removed: number; skipped: number }>
  onClose: (done: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit() {
    if (busy || !items.length) return
    setBusy(true)
    try {
      const { removed, skipped } = await onRemove(items.map((item) => item.id))
      if (skipped)
        message.warning(
          `Đã xóa ${removed} ${noun}. Bỏ qua ${skipped} ${noun}. ${skipReason}`,
          7,
        )
      else message.success(`Đã xóa ${removed} ${noun}.`)
      onClose(true)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể xóa. Hãy thử lại.',
      )
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      title={`Xóa ${items.length} ${noun}?`}
      okText={`Xóa ${items.length} ${noun}`}
      okButtonProps={{ danger: true }}
      confirmLoading={busy}
      cancelText="Quay lại"
      cancelButtonProps={{ disabled: busy }}
      onCancel={() => {
        if (!busy) onClose(false)
      }}
      onOk={submit}
    >
      <ul
        style={{
          maxHeight: 145,
          overflowY: 'auto',
          overflowWrap: 'anywhere',
          paddingLeft: 20,
        }}
      >
        {items.map((item) => (
          <li key={item.id}>{item.name}</li>
        ))}
      </ul>
      <p>{children}</p>
      <p>{skipReason}</p>
      {error && <p role="alert">{error}</p>}
    </Modal>
  )
}
