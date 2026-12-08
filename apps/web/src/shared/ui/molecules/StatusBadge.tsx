import { Space } from 'antd'
import { type DotStatus, StatusDot } from '../atoms/StatusDot'

export function StatusBadge({
  status,
  label,
}: {
  status: DotStatus
  label: string
}) {
  return (
    <Space size={8}>
      <StatusDot status={status} />
      <span>{label}</span>
    </Space>
  )
}
