import { Readable } from 'node:stream'
import { Hono } from 'hono'
import { HttpError } from '../../lib/http-error'
import type { MediaCleanup } from './cleanup'
import type { MediaService } from './media.service'
import { isPurpose } from './media-rules'

type NodeEnv = { incoming?: Readable }

export function mediaRoutes(svc: MediaService, cleanup?: MediaCleanup) {
  return new Hono()
    .post('/cleanup-now', async (c) => {
      if (!cleanup)
        throw new HttpError(501, 'not_implemented', 'Chưa bật dọn file')
      return c.json(await cleanup.runNow())
    })
    .post('/', async (c) => {
      const purpose = c.req.query('purpose')
      if (!isPurpose(purpose)) {
        throw new HttpError(
          400,
          'invalid_input',
          'purpose phải là image, video hoặc reel',
        )
      }
      const incoming = (c.env as NodeEnv | undefined)?.incoming
      let body: Readable
      if (incoming) {
        body = incoming
      } else {
        const web = c.req.raw.body
        if (!web) {
          throw new HttpError(400, 'invalid_input', 'Thiếu nội dung upload')
        }
        body = Readable.fromWeb(web as import('node:stream/web').ReadableStream)
      }
      return c.json(
        await svc.upload({
          contentType: c.req.header('content-type'),
          body,
          purpose,
        }),
      )
    })
    .get('/:id/file', async (c) => {
      const { stream, mime, size } = await svc.openFile(c.req.param('id'))
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        headers: { 'content-type': mime, 'content-length': String(size) },
      })
    })
}
