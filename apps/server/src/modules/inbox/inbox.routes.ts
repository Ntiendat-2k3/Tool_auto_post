import { updateVideoCaptionSchema, videoFiltersSchema } from '@tap/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { parse, readJson } from '../../lib/route-input'
import type { InboxService } from './inbox.service'

export function inboxRoutes(svc: InboxService) {
  return new Hono()
    .get('/', async (c) => c.json(await svc.overview()))
    .get('/videos', async (c) =>
      c.json(await svc.videos(parse(videoFiltersSchema, c.req.query()))),
    )
    .post('/videos/remove', async (c) => {
      const { videoIds } = parse(
        z.object({ videoIds: z.array(z.uuid()).min(1).max(500) }),
        await readJson(c),
      )
      return c.json(await svc.removeVideos(videoIds))
    })
    .patch('/videos/:id/caption', async (c) => {
      const id = parse(z.uuid(), c.req.param('id'))
      const { text } = parse(updateVideoCaptionSchema, await readJson(c))
      return c.json(await svc.updateCaption(id, text))
    })
    .post('/videos/:id/regenerate-caption', async (c) =>
      c.json(await svc.regenerateCaption(parse(z.uuid(), c.req.param('id')))),
    )
    .post('/videos/:id/approve', async (c) =>
      c.json(await svc.approveVideo(parse(z.uuid(), c.req.param('id')))),
    )
    .post('/videos/:id/unapprove', async (c) =>
      c.json(await svc.unapproveVideo(parse(z.uuid(), c.req.param('id')))),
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
