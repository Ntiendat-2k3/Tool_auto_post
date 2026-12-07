import type { HealthResponse } from '@tap/shared'
import { Card, Space, Typography } from 'antd'
import { StatusBadge } from '../../../shared/ui/molecules/StatusBadge'

type Props = {
  query: {
    data: HealthResponse | undefined
    isError: boolean
    isPending: boolean
  }
}

export function HealthStatusCard({ query }: Props) {
  const { data, isError, isPending } = query

  return (
    <Card title="Trạng thái hệ thống">
      {isError ? (
        <StatusBadge status="error" label="Không kết nối được API" />
      ) : isPending || !data ? (
        <StatusBadge status="loading" label="Đang kiểm tra..." />
      ) : (
        <Space orientation="vertical">
          <StatusBadge
            status={data.api}
            label={`API: ${data.api === 'ok' ? 'OK' : 'Lỗi'}`}
          />
          <StatusBadge
            status={data.db}
            label={`Cơ sở dữ liệu: ${data.db === 'ok' ? 'OK' : 'Lỗi'}`}
          />
          <Typography.Text type="secondary">
            Kiểm tra lúc {new Date(data.checkedAt).toLocaleString('vi-VN')}
          </Typography.Text>
        </Space>
      )}
    </Card>
  )
}
