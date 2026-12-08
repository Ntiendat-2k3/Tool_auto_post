import { createFileRoute } from '@tanstack/react-router'
import { HealthStatusCard } from '../features/health/ui/HealthStatusCard'
import { useHealth } from '../features/health/use-health'

export const Route = createFileRoute('/')({
  component: Overview,
})

function Overview() {
  const query = useHealth()
  return <HealthStatusCard query={query} />
}
