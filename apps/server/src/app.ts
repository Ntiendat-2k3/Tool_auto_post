import { Hono } from 'hono'
import { errorHandler } from './lib/http-error'
import { healthRoutes } from './modules/health/health.routes'
import type { HealthService } from './modules/health/health.service'

export function createApp(deps: { health: HealthService }) {
  const app = new Hono()
  app.route('/api/health', healthRoutes(deps.health))
  app.notFound((c) =>
    c.json({ error: { code: 'not_found', message: 'Không tìm thấy' } }, 404),
  )
  app.onError(errorHandler)
  return app
}
