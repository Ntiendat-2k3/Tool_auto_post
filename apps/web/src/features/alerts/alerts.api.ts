import { useQuery } from '@tanstack/react-query'
import { type AlertDto, alertDto } from '@tap/shared'
import { z } from 'zod'
import { http } from '../../shared/lib/http'

export function fetchAlerts(state: 'open' | 'history'): Promise<AlertDto[]> {
  return http(`/api/alerts?state=${state}`, { schema: z.array(alertDto) })
}

/** Cảnh báo đang mở; máy chủ kiểm tra mỗi 10 phút nên tải lại theo phút. */
export function useOpenAlerts() {
  return useQuery({
    queryKey: ['alerts', 'open'],
    queryFn: () => fetchAlerts('open'),
    refetchInterval: 60_000,
  })
}
