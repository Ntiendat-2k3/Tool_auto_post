import { createFileRoute } from '@tanstack/react-router'
import { Alert } from 'antd'
import { useOpenAlerts } from '../features/alerts/alerts.api'
import { sortAlerts } from '../features/alerts/ui/AlertList'
import { useDashboard } from '../features/dashboard/dashboard.api'
import { DashboardCards } from '../features/dashboard/ui/DashboardCards'
import { usePages } from '../features/pages/use-pages'

export const Route = createFileRoute('/')({
  component: Overview,
})

function Overview() {
  const dashboard = useDashboard()
  const pages = usePages()
  const alerts = useOpenAlerts()
  const topAlert = alerts.data ? (sortAlerts(alerts.data)[0] ?? null) : null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {dashboard.isError && (
        <Alert type="error" showIcon message={dashboard.error.message} />
      )}
      {dashboard.data && (
        <DashboardCards
          data={dashboard.data}
          pages={pages.data ?? []}
          topAlert={topAlert}
        />
      )}
    </div>
  )
}
