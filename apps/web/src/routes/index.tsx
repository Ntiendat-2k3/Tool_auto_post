import { createFileRoute } from '@tanstack/react-router'
import { Alert } from 'antd'
import { useDashboard } from '../features/dashboard/dashboard.api'
import { DashboardCards } from '../features/dashboard/ui/DashboardCards'
import { HealthStatusCard } from '../features/health/ui/HealthStatusCard'
import { useHealth } from '../features/health/use-health'
import { usePages } from '../features/pages/use-pages'

export const Route = createFileRoute('/')({
  component: Overview,
})

function Overview() {
  const health = useHealth()
  const dashboard = useDashboard()
  const pages = usePages()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {dashboard.isError && (
        <Alert type="error" showIcon message={dashboard.error.message} />
      )}
      {dashboard.data && (
        <DashboardCards data={dashboard.data} pages={pages.data ?? []} />
      )}
      <HealthStatusCard query={health} />
    </div>
  )
}
