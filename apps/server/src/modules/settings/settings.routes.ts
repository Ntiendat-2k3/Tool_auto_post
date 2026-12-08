import { Hono } from 'hono'
import { HttpError } from '../../lib/http-error'
import type { SettingsService } from './settings.service'

export function settingsRoutes(svc: SettingsService) {
  return new Hono()
    .get('/', async (c) => c.json(await svc.get()))
    .put('/', async (c) => {
      let body: unknown
      try {
        body = await c.req.json()
      } catch {
        throw new HttpError(400, 'invalid_input', 'Nội dung JSON không hợp lệ')
      }
      return c.json(await svc.update(body))
    })
}
