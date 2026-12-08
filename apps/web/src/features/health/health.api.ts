import { type HealthResponse, healthResponseSchema } from '@tap/shared'
import { http } from '../../shared/lib/http'

export function fetchHealth(): Promise<HealthResponse> {
  return http('/api/health', { schema: healthResponseSchema })
}
