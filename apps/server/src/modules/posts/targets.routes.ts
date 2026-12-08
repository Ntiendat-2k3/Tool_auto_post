import { TARGET_STATUSES, updateTargetSchema } from '@tap/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { parse, readJson } from '../../lib/route-input'
import type { TargetsService } from './targets.service'

const filterSchema = z.object({
  pageId: z.string().min(1).optional(),
  status: z.enum(TARGET_STATUSES).optional(),
})
const retryBody = z.object({ at: z.iso.datetime().optional() })

export function targetsRoutes(svc: TargetsService) {
  return new Hono()
    .get('/', async (c) =>
      c.json(
        await svc.list(
          parse(filterSchema, {
            pageId: c.req.query('pageId'),
            status: c.req.query('status'),
          }),
        ),
      ),
    )
    .post('/:id/cancel', async (c) =>
      c.json(await svc.cancel(c.req.param('id'))),
    )
    .post('/:id/retry', async (c) => {
      const { at } = parse(retryBody, await readJson(c, { emptyOk: true }))
      return c.json(
        await svc.retry(c.req.param('id'), at ? new Date(at) : undefined),
      )
    })
    .patch('/:id', async (c) =>
      c.json(
        await svc.update(
          c.req.param('id'),
          parse(updateTargetSchema, await readJson(c)),
        ),
      ),
    )
    .get('/:id/variant', async (c) =>
      c.json(await svc.freshVariant(c.req.param('id'))),
    )
}

export function dashboardRoutes(svc: TargetsService) {
  return new Hono().get('/', async (c) => c.json(await svc.dashboard()))
}
