import { overviewRange } from '@tap/shared'
import { Hono } from 'hono'

export type InsightsService = {
  overview(days: number): Promise<unknown>
  content(days: number, pageId: string | null): Promise<unknown>
  /** Bắt đầu đồng bộ ngay; không chờ xong (Facebook có thể mất vài phút). */
  syncNow(): void
}

export function insightsRoutes(svc: InsightsService) {
  return new Hono()
    .get('/', async (c) =>
      c.json(await svc.overview(overviewRange.parse(c.req.query('days')))),
    )
    .get('/posts', async (c) =>
      c.json(
        await svc.content(
          overviewRange.parse(c.req.query('days')),
          c.req.query('pageId') || null,
        ),
      ),
    )
    .post('/sync', (c) => {
      svc.syncNow()
      return c.body(null, 202)
    })
}
