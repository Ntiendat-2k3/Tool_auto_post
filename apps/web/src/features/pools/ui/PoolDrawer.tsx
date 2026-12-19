import type { PoolKind } from '@tap/shared'
import { Drawer } from 'antd'
import { PoolManager } from './PoolManager'

/** Ngăn quản lý kho mở từ trang dùng kho đó (Soạn bài, Fanpage). */
export function PoolDrawer({
  title,
  kinds,
  showAssign = false,
  open,
  onClose,
}: {
  title: string
  kinds: readonly PoolKind[]
  showAssign?: boolean
  open: boolean
  onClose: () => void
}) {
  return (
    <Drawer
      title={title}
      size="min(1240px, 100vw)"
      open={open}
      onClose={onClose}
      closable={{ 'aria-label': `Đóng ${title.toLowerCase()}` }}
      styles={{ body: { padding: 'clamp(10px, 2vw, 24px)' } }}
      destroyOnHidden
    >
      <PoolManager kinds={kinds} showAssign={showAssign} />
    </Drawer>
  )
}
