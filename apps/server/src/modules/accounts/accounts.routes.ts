import { Hono } from 'hono'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error'
import type { AccountsService } from './accounts.service'

async function readJson(c: { req: { json(): Promise<unknown> } }) {
  try {
    return await c.req.json()
  } catch {
    throw new HttpError(400, 'invalid_input', 'Nội dung JSON không hợp lệ')
  }
}

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input)
  if (!r.success)
    throw new HttpError(
      400,
      'invalid_input',
      r.error.issues.map((i) => i.message).join('; '),
    )
  return r.data
}

const addBody = z.object({ userToken: z.string().min(1) })
const patchBody = z.object({ status: z.string() })

/** `/api/accounts` — không bao giờ trả token. */
export function accountsRoutes(svc: AccountsService) {
  return new Hono()
    .get('/', async (c) => c.json(await svc.list()))
    .post('/', async (c) => {
      const { userToken } = parse(addBody, await readJson(c))
      return c.json(await svc.add(userToken), 201)
    })
    .post('/:id/refresh', async (c) =>
      c.json(await svc.refresh(c.req.param('id'))),
    )
    .patch('/:id', async (c) => {
      const { status } = parse(patchBody, await readJson(c))
      return c.json(await svc.setStatus(c.req.param('id'), status))
    })
    .delete('/:id', async (c) => {
      await svc.remove(c.req.param('id'))
      return c.body(null, 204)
    })
}
