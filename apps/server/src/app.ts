import { Hono } from 'hono'
import { hostGuard } from './lib/host-guard'
import { errorHandler } from './lib/http-error'
import { healthRoutes } from './modules/health/health.routes'
import type { HealthService } from './modules/health/health.service'
import { settingsRoutes } from './modules/settings/settings.routes'
import type { SettingsService } from './modules/settings/settings.service'

export function createApp(deps: {
  health: HealthService
  settings: SettingsService
  allowedHosts: string[]
}) {
  const app = new Hono()
  app.use('*', hostGuard({ allowedHosts: deps.allowedHosts }))
  app.route('/api/health', healthRoutes(deps.health))
  app.route('/api/settings', settingsRoutes(deps.settings))
  app.notFound((c) =>
    c.json({ error: { code: 'not_found', message: 'Không tìm thấy' } }, 404),
  )
  app.onError(errorHandler)
  return app
}
