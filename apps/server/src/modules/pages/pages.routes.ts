import { Hono } from 'hono'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error'
import type { PoolsService } from '../pools/pools.service'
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
const patchBody = z
  .object({ status: z.string().optional(), publishMode: z.string().optional() })
  .refine((b) => b.status !== undefined || b.publishMode !== undefined, {
    message: 'Cần status hoặc publishMode',
  })
const slotsBody = z.object({
  slots: z.array(
    z.object({
      id: z.string().optional(),
      timeOfDay: z.string(),
      weekdays: z.array(z.number()),
    }),
  ),
})

export function pagesRoutes(svc: PagesService, pools: PoolsService) {
  return (
    new Hono()
      .get('/', async (c) => c.json(await svc.list()))
      .post('/remove', async (c) => {
        const { pageIds } = parse(
          z.object({
            pageIds: z.array(z.string().trim().min(1)).min(1).max(500),
          }),
          await readJson(c),
        )
        return c.json(await svc.removeMany(pageIds))
      })
      .post('/candidates', async (c) => {
        const { userToken } = parse(tokenBody, await readJson(c))
        return c.json(await svc.listCandidates(userToken))
      })
      .post('/import', async (c) => {
        const { userToken, pageIds } = parse(importBody, await readJson(c))
        return c.json(await svc.importPages(userToken, pageIds))
      })
      .patch('/:id', async (c) => {
        const { status, publishMode } = parse(patchBody, await readJson(c))
        const id = c.req.param('id')
        if (status !== undefined) await svc.setStatus(id, status)
        // Đổi chế độ đăng trả { page, failed }: failed = bài hẹn trên Facebook gỡ lỗi.
        if (publishMode !== undefined)
          return c.json(await svc.setPublishMode(id, publishMode))
        return c.json(await svc.get(id))
      })
      // Kho hiệu lực cho ghi chú "Để trống sẽ bốc từ kho X" ở màn Soạn bài.
      .get('/:id/pool-summary', async (c) =>
        c.json(await pools.summaryForPage(c.req.param('id'))),
      )
      .post('/:id/check', async (c) =>
        c.json(await svc.check(c.req.param('id'))),
      )
      .get('/:id/slots', async (c) =>
        c.json(await svc.getSlots(c.req.param('id'))),
      )
      .put('/:id/slots', async (c) => {
        const { slots } = parse(slotsBody, await readJson(c))
        return c.json(await svc.replaceSlots(c.req.param('id'), slots))
      })
  )
}
