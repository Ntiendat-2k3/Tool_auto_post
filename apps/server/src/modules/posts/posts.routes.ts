import { createPostSchema, postDraftSchema } from '@tap/shared'
import { Hono } from 'hono'
import { parse, readJson } from '../../lib/route-input'
import type { PostsService } from './posts.service'

export function postsRoutes(svc: PostsService) {
  return new Hono()
    .post('/preview', async (c) =>
      c.json(await svc.preview(parse(postDraftSchema, await readJson(c)))),
    )
    .post('/', async (c) =>
      c.json(await svc.create(parse(createPostSchema, await readJson(c))), 201),
    )
}
