import { Hono } from 'hono'
import type { AlertsService } from './alerts.service'

export function alertsRoutes(svc: AlertsService) {
  return new Hono()
    .get('/', async (c) =>
      c.json(
        await svc.list(c.req.query('state') === 'history' ? 'history' : 'open'),
      ),
    )
    .post('/run', async (c) => {
      await svc.run()
      return c.json(await svc.list('open'))
    })
    .post('/:id/dismiss', async (c) => {
      await svc.dismiss(c.req.param('id'))
      return c.body(null, 204)
    })
}
