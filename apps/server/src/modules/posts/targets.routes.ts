import {
  backfillCommentsBody,
  TARGET_STATUSES,
  updateTargetSchema,
} from '@tap/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { parse, readJson } from '../../lib/route-input'
import { csvFilename, toCsv } from './export-csv'
import type { TargetsService } from './targets.service'

const filterSchema = z.object({
  targetId: z.uuid().optional(),
  pageId: z.string().min(1).optional(),
  status: z.enum(TARGET_STATUSES).optional(),
  groupId: z.string().min(1).optional(),
})
const queryFilter = (c: { req: { query(k: string): string | undefined } }) =>
  parse(filterSchema, {
    targetId: c.req.query('targetId'),
    pageId: c.req.query('pageId'),
    status: c.req.query('status'),
    groupId: c.req.query('groupId'),
  })
/** Mức trần an toàn cho xuất CSV (danh sách thường vẫn giới hạn 500). */
const EXPORT_LIMIT = 50_000
const retryBody = z.object({ at: z.iso.datetime().optional() })
const removeBody = z.object({ targetIds: z.array(z.uuid()).min(1).max(500) })

export function targetsRoutes(svc: TargetsService) {
  return new Hono()
    .get('/', async (c) => c.json(await svc.list(queryFilter(c))))
    .get('/export.csv', async (c) => {
      const rows = await svc.list({ ...queryFilter(c), limit: EXPORT_LIMIT })
      return new Response(toCsv(rows), {
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="${csvFilename(new Date())}"`,
        },
      })
    })
    .post('/remove', async (c) => {
      const { targetIds } = parse(removeBody, await readJson(c))
      return c.json(await svc.removeFromQueue(targetIds))
    })
    .post('/backfill-comment', async (c) =>
      c.json(
        await svc.backfillComments(
          parse(backfillCommentsBody, await readJson(c)),
        ),
      ),
    )
    .post('/:id/cancel', async (c) =>
      c.json(await svc.cancel(c.req.param('id'))),
    )
    .post('/:id/schedule', async (c) =>
      c.json(await svc.schedule(c.req.param('id'))),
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
