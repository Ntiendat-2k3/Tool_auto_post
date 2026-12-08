import { Hono } from 'hono'
import { z } from 'zod'
import { parse, readJson } from '../../lib/route-input'
import type { GroupsService } from './groups.service'

const nameBody = z.object({ name: z.string() })
const pagesBody = z.object({ pageIds: z.array(z.string().min(1)) })

export function groupsRoutes(svc: GroupsService) {
  return new Hono()
    .get('/', async (c) => c.json(await svc.list()))
    .post('/', async (c) => {
      const { name } = parse(nameBody, await readJson(c))
      return c.json(await svc.create(name), 201)
    })
    .patch('/:id', async (c) => {
      const { name } = parse(nameBody, await readJson(c))
      return c.json(await svc.rename(c.req.param('id'), name))
    })
    .delete('/:id', async (c) => {
      await svc.remove(c.req.param('id'))
      return c.body(null, 204)
    })
    .put('/:id/pages', async (c) => {
      const { pageIds } = parse(pagesBody, await readJson(c))
      return c.json(await svc.assignPages(c.req.param('id'), pageIds))
    })
}
