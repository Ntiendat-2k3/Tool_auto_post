import { generateCaptionsBody } from '@tap/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { parse, readJson } from '../../lib/route-input'
import type { CaptionAiService } from './caption-ai.service'
export function captionAiRoutes(service: CaptionAiService) {
  const app = new Hono()
  app.get('/status', async (c) => c.json(await service.getStatus()))
  app.post('/test', async (c) => c.json(await service.testConnection()))
  app.get('/pools/:id/context', async (c) =>
    c.json(
      await service.getPoolContext(parse(z.string().uuid(), c.req.param('id'))),
    ),
  )
  app.post('/generate', async (c) =>
    c.json(
      await service.generate(parse(generateCaptionsBody, await readJson(c))),
    ),
  )
  return app
}
