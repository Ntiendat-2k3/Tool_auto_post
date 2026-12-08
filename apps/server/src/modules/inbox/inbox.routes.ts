import { Hono } from 'hono'
import type { InboxService } from './inbox.service'

export function inboxRoutes(svc: InboxService) {
  return new Hono()
    .get('/', async (c) => c.json(await svc.overview()))
    .post('/sync', async (c) => {
      await svc.syncFolders()
      return c.json({ ok: true })
    })
    .post('/open', async (c) => {
      await svc.open()
      return c.json({ ok: true })
    })
}
