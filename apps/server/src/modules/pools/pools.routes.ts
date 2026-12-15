import {
  contentModeSchema,
  linkFormatRuleSchema,
  POOL_KINDS,
  poolStrategySchema,
  renderSpintax,
} from '@tap/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { parse, readJson } from '../../lib/route-input'
import {
  createLinkFormatService,
  type LinkFormatService,
} from './link-format.service'
import type { PoolsService } from './pools.service'

const createBody = z.object({
  kind: z.enum(POOL_KINDS),
  name: z.string(),
  strategy: poolStrategySchema.optional(),
})
const patchBody = z
  .object({
    name: z.string().optional(),
    strategy: poolStrategySchema.optional(),
    linkedLinkPoolId: z.string().min(1).nullable().optional(),
  })
  .refine(
    (b) =>
      b.name !== undefined ||
      b.strategy !== undefined ||
      b.linkedLinkPoolId !== undefined,
    { message: 'Cần ít nhất một trường để cập nhật' },
  )
const itemsBody = z.union([
  z.object({ texts: z.array(z.string()) }),
  z.object({ rawText: z.string() }),
])
const importBody = z.object({
  rawText: z.string(),
  format: z.enum(['txt', 'csv']),
  mode: z.enum(['append', 'replace']),
})
const assignBody = z.object({
  ownerType: z.enum(['page', 'group']),
  ownerId: z.string().min(1),
  kind: z.enum(POOL_KINDS),
  poolId: z.string().min(1).nullable(),
  mode: contentModeSchema.nullable().optional(),
  linkPoolId: z.string().min(1).nullable().optional(),
})
const assignBulkBody = z.object({
  ownerType: z.enum(['page', 'group']),
  ownerIds: z.array(z.string().min(1)).min(1),
  kind: z.enum(POOL_KINDS),
  poolId: z.string().min(1).nullable(),
  mode: contentModeSchema.nullable().optional(),
  linkPoolId: z.string().min(1).nullable().optional(),
})
const linkFormatBody = z.object({
  list: z.array(linkFormatRuleSchema),
})
const linkFormatTestBody = z.object({
  text: z.string(),
  rules: z.array(linkFormatRuleSchema).optional(),
})
const spintaxPreviewBody = z.object({
  text: z.string(),
  count: z.number().int().min(1).max(20).default(5),
  caption: z.string().optional(),
  link: z.string().optional(),
})

const fallbackLinkFormat = createLinkFormatService({
  repo: { getAll: async () => ({}), setMany: async () => {} },
})

export function poolsRoutes(
  svc: PoolsService,
  linkFormat: LinkFormatService = fallbackLinkFormat,
) {
  return (
    new Hono()
      .get('/', async (c) => c.json(await svc.list()))
      // Khai báo mọi static path trước '/:id' để không bị nuốt thành id.
      .get('/assignments', async (c) => c.json(await svc.listAssignments()))
      .get('/link-format', async (c) =>
        c.json({ list: await linkFormat.getRules() }),
      )
      .put('/link-format', async (c) => {
        const { list } = parse(linkFormatBody, await readJson(c))
        return c.json({ list: await linkFormat.saveRules(list) })
      })
      .post('/link-format/test', async (c) => {
        const { text, rules } = parse(linkFormatTestBody, await readJson(c))
        return c.json(await linkFormat.test(text, rules))
      })
      .post('/spintax-preview', async (c) => {
        const { text, count, caption, link } = parse(
          spintaxPreviewBody,
          await readJson(c),
        )
        const now = new Date()
        const variants = Array.from({ length: count }, () =>
          renderSpintax(text, Math.random, { now, caption, link }),
        )
        return c.json({ variants })
      })
      .post('/', async (c) => {
        const { kind, name, strategy } = parse(createBody, await readJson(c))
        return c.json(await svc.create(kind, name, strategy), 201)
      })
      .put('/assign', async (c) => {
        await svc.assign(parse(assignBody, await readJson(c)))
        return c.body(null, 204)
      })
      .put('/assign-bulk', async (c) => {
        await svc.assignBulk(parse(assignBulkBody, await readJson(c)))
        return c.body(null, 204)
      })
      .patch('/:id', async (c) => {
        const patch = parse(patchBody, await readJson(c))
        return c.json(await svc.update(c.req.param('id'), patch))
      })
      .delete('/:id', async (c) => {
        await svc.remove(c.req.param('id'))
        return c.body(null, 204)
      })
      .get('/:id/items', async (c) =>
        c.json(await svc.listItems(c.req.param('id'))),
      )
      .post('/:id/items', async (c) => {
        const body = parse(itemsBody, await readJson(c))
        const input = 'texts' in body ? body.texts : body.rawText
        return c.json(await svc.addItems(c.req.param('id'), input), 201)
      })
      .post('/:id/items/replace', async (c) => {
        const body = parse(itemsBody, await readJson(c))
        const input = 'texts' in body ? body.texts : body.rawText
        return c.json(await svc.replaceItems(c.req.param('id'), input))
      })
      .post('/:id/items/import', async (c) => {
        const { rawText, format, mode } = parse(importBody, await readJson(c))
        return c.json(
          await svc.importSequential(
            c.req.param('id'),
            { rawText, format },
            mode,
          ),
        )
      })
      .delete('/:id/items', async (c) => {
        await svc.clearItems(c.req.param('id'))
        return c.body(null, 204)
      })
      .delete('/:id/items/:itemId', async (c) => {
        await svc.removeItem(c.req.param('id'), c.req.param('itemId'))
        return c.body(null, 204)
      })
  )
}
