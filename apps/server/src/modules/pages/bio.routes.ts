import {
  applyBulkBioBody,
  applySinglePageBioBody,
  undoBioBatchBody,
} from '@tap/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error'
import type { BioService } from './bio.service'

function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value)
  if (!result.success)
    throw new HttpError(
      400,
      'invalid_input',
      result.error.issues.map((i) => i.message).join('; '),
    )
  return result.data
}
export function bioRoutes(service: BioService) {
  return new Hono()
    .post('/page/:id', async (c) =>
      c.json(
        await service.startBatch({
          ...parse(
            applySinglePageBioBody,
            await c.req.json().catch(() => null),
          ),
          scope: 'page',
          pageId: c.req.param('id'),
        }),
      ),
    )
    .post('/apply', async (c) =>
      c.json(
        await service.startBatch(
          parse(applyBulkBioBody, await c.req.json().catch(() => null)),
        ),
      ),
    )
    .get('/batches', async (c) =>
      c.json(
        await service.listBatches(
          parse(
            z.coerce.number().int().positive().optional(),
            c.req.query('limit'),
          ),
        ),
      ),
    )
    .get('/batches/:id', async (c) =>
      c.json(
        await service.getBatch(parse(z.string().uuid(), c.req.param('id'))),
      ),
    )
    .post('/undo', async (c) =>
      c.json(
        await service.undoBatch(
          parse(undoBioBatchBody, await c.req.json().catch(() => null)).batchId,
        ),
      ),
    )
}
