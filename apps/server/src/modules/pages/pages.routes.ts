import { Hono } from 'hono'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error'
import type { PagesService } from './pages.service'

async function readJson(c: { req: { json(): Promise<unknown> } }) {
  try {
    return await c.req.json()
  } catch {
    throw new HttpError(400, 'invalid_input', 'Nội dung JSON không hợp lệ')
  }
}

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input)
  if (!r.success) {
    throw new HttpError(
      400,
      'invalid_input',
      r.error.issues.map((i) => i.message).join('; '),
    )
  }
  return r.data
}

const tokenBody = z.object({ userToken: z.string().min(1) })
const importBody = tokenBody.extend({ pageIds: z.array(z.string().min(1)) })
const statusBody = z.object({ status: z.string() })
const slotsBody = z.object({
  slots: z.array(
    z.object({
      id: z.string().optional(),
      timeOfDay: z.string(),
      weekdays: z.array(z.number()),
    }),
  ),
})

export function pagesRoutes(svc: PagesService) {
  return new Hono()
    .get('/', async (c) => c.json(await svc.list()))
    .post('/candidates', async (c) => {
      const { userToken } = parse(tokenBody, await readJson(c))
      return c.json(await svc.listCandidates(userToken))
    })
    .post('/import', async (c) => {
      const { userToken, pageIds } = parse(importBody, await readJson(c))
      return c.json(await svc.importPages(userToken, pageIds))
    })
    .patch('/:id', async (c) => {
      const { status } = parse(statusBody, await readJson(c))
      return c.json(await svc.setStatus(c.req.param('id'), status))
    })
    .post('/:id/check', async (c) => c.json(await svc.check(c.req.param('id'))))
    .get('/:id/slots', async (c) =>
      c.json(await svc.getSlots(c.req.param('id'))),
    )
    .put('/:id/slots', async (c) => {
      const { slots } = parse(slotsBody, await readJson(c))
      return c.json(await svc.replaceSlots(c.req.param('id'), slots))
    })
}
