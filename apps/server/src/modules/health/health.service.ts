import type { HealthResponse } from '@tap/shared'

export type HealthService = ReturnType<typeof createHealthService>

export function createHealthService(deps: {
  pingDb: () => Promise<void>
  now?: () => Date
}) {
  const now = deps.now ?? (() => new Date())
  return {
    async check(): Promise<HealthResponse> {
      let db: HealthResponse['db'] = 'ok'
      try {
        await deps.pingDb()
      } catch {
        db = 'error'
      }
      return { api: 'ok', db, checkedAt: now().toISOString() }
    },
  }
}
