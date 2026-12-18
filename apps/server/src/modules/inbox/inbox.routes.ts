import { videoFiltersSchema } from '@tap/shared'
import { Hono } from 'hono'
import { parse } from '../../lib/route-input'
import type { InboxService } from './inbox.service'

export function inboxRoutes(svc: InboxService) {
  return new Hono()
    .get('/', async (c) => c.json(await svc.overview()))
    .get('/videos', async (c) =>
      c.json(await svc.videos(parse(videoFiltersSchema, c.req.query()))),
    )
    .post('/sync', async (c) => {
      await svc.syncFolders()
      return c.json({ ok: true })
    })
    .post('/open', async (c) => {
      await svc.open()
      return c.json({ ok: true })
    })
}
