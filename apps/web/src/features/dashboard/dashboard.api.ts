import { useQuery } from '@tanstack/react-query'
import { pageDto, targetDto } from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

const dashboardSchema = z.object({
  upcoming24h: z.array(targetDto),
  recentPublished: z.array(targetDto),
  failedCount: z.number().int(),
  invalidPages: z.array(pageDto),
})
export type Dashboard = z.infer<typeof dashboardSchema>

export function fetchDashboard(): Promise<Dashboard> {
  return http('/api/dashboard', { schema: dashboardSchema })
}

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: fetchDashboard,
    refetchInterval: 15_000,
  })
}
