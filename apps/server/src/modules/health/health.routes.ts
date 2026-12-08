import { Hono } from 'hono'
import type { HealthService } from './health.service'

export function healthRoutes(svc: HealthService) {
  return new Hono().get('/', async (c) => c.json(await svc.check()))
}
