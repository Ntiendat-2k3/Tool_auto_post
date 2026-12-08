import { POOL_KINDS } from '@tap/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { parse, readJson } from '../../lib/route-input'
import type { PoolsService } from './pools.service'

const createBody = z.object({ kind: z.enum(POOL_KINDS), name: z.string() })
const nameBody = z.object({ name: z.string() })
const itemsBody = z.object({ texts: z.array(z.string()) })
const assignBody = z.object({
  ownerType: z.enum(['page', 'group']),
  ownerId: z.string().min(1),
  kind: z.enum(POOL_KINDS),
  poolId: z.string().min(1).nullable(),
})

export function poolsRoutes(svc: PoolsService) {
  return (
    new Hono()
      .get('/', async (c) => c.json(await svc.list()))
      // Khai báo trước '/:id' để 'assignments' không bị coi là id.
      .get('/assignments', async (c) => c.json(await svc.listAssignments()))
      .post('/', async (c) => {
        const { kind, name } = parse(createBody, await readJson(c))
        return c.json(await svc.create(kind, name), 201)
      })
      // Khai báo trước '/:id' để 'assign' không bị coi là id.
      .put('/assign', async (c) => {
        await svc.assign(parse(assignBody, await readJson(c)))
        return c.body(null, 204)
      })
      .patch('/:id', async (c) => {
        const { name } = parse(nameBody, await readJson(c))
        return c.json(await svc.rename(c.req.param('id'), name))
      })
      .delete('/:id', async (c) => {
        await svc.remove(c.req.param('id'))
        return c.body(null, 204)
      })
      .get('/:id/items', async (c) =>
        c.json(await svc.listItems(c.req.param('id'))),
      )
      .post('/:id/items', async (c) => {
        const { texts } = parse(itemsBody, await readJson(c))
        return c.json(await svc.addItems(c.req.param('id'), texts), 201)
      })
      .delete('/:id/items/:itemId', async (c) => {
        await svc.removeItem(c.req.param('id'), c.req.param('itemId'))
        return c.body(null, 204)
      })
  )
}
