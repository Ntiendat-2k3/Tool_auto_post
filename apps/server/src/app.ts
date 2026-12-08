import { Hono } from 'hono'
import { hostGuard } from './lib/host-guard'
import { errorHandler } from './lib/http-error'
import { healthRoutes } from './modules/health/health.routes'
import type { HealthService } from './modules/health/health.service'
import { mediaRoutes } from './modules/media/media.routes'
import type { MediaService } from './modules/media/media.service'
import { pagesRoutes } from './modules/pages/pages.routes'
import type { PagesService } from './modules/pages/pages.service'
import { settingsRoutes } from './modules/settings/settings.routes'
import type { SettingsService } from './modules/settings/settings.service'

export function createApp(deps: {
  health: HealthService
  settings: SettingsService
  pages: PagesService
  media: MediaService
  allowedHosts: string[]
}) {
  const app = new Hono()
  app.use('*', hostGuard({ allowedHosts: deps.allowedHosts }))
  app.route('/api/health', healthRoutes(deps.health))
  app.route('/api/settings', settingsRoutes(deps.settings))
  app.route('/api/pages', pagesRoutes(deps.pages))
  app.route('/api/media', mediaRoutes(deps.media))
  app.notFound((c) =>
    c.json({ error: { code: 'not_found', message: 'Không tìm thấy' } }, 404),
  )
  app.onError(errorHandler)
  return app
}
