import { Hono } from 'hono'
import { z } from 'zod'
import { parse, readJson } from '../../lib/route-input'
import type { RulesService } from './rules.service'

const applyBody = z.object({
  targets: z
    .array(z.object({ type: z.literal('page'), id: z.string().min(1) }))
    .min(1),
  // Rule được kiểm bằng scheduleRuleSchema trong service (400 invalid_rule).
  rule: z.unknown(),
})
const globalBody = z.object({ rule: z.unknown() })
const previewBody = z.object({ pageId: z.string().min(1), rule: z.unknown() })

// GET /:ownerType/:ownerId đăng ký sau /effective/:pageId để không bắt nhầm đường dẫn đó.
export function rulesRoutes(svc: RulesService) {
  return new Hono()
    .get('/effective/:pageId', async (c) =>
      c.json(await svc.getEffective(c.req.param('pageId'))),
    )
    .get('/global', async (c) => c.json(await svc.getGlobal()))
    .get('/:ownerType/:ownerId', async (c) =>
      c.json(
        await svc.getOwn(c.req.param('ownerType'), c.req.param('ownerId')),
      ),
    )
    .put('/', async (c) => {
      const { targets, rule } = parse(applyBody, await readJson(c))
      return c.json(await svc.applyToTargets(targets, rule))
    })
    .post('/preview', async (c) => {
      const { pageId, rule } = parse(previewBody, await readJson(c))
      return c.json(await svc.preview(pageId, rule))
    })
    .put('/global', async (c) => {
      const { rule } = parse(globalBody, await readJson(c))
      return c.json({ rule: await svc.setGlobal(rule) })
    })
    .delete('/:ownerType/:ownerId', async (c) => {
      await svc.removeOwner(c.req.param('ownerType'), c.req.param('ownerId'))
      return c.body(null, 204)
    })
}
