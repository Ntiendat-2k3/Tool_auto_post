import { Readable } from 'node:stream'
import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'
import { HttpError } from '../../lib/http-error'
import { scrubToken } from '../facebook/graph-error'
import type { MediaService } from '../media/media.service'

const origin = 'https://generativelanguage.googleapis.com'
const fileSchema = z.object({
  name: z.string().regex(/^files\/[\w-]+$/),
  state: z.string(),
  uri: z.string().optional(),
})
type Request = (url: string, init: RequestInit) => Promise<Response>

export async function withGeminiVideo<T>(
  media: Pick<MediaService, 'openFile'>,
  mediaId: string,
  key: string,
  request: Request,
  generate: (file: { mimeType: string; fileUri: string }) => Promise<T>,
): Promise<T> {
  const { stream, mime, size } = await media.openFile(mediaId)
  // Attach the stream error handler before waiting for the upload session.
  const body = Readable.toWeb(stream, {
    strategy: { highWaterMark: 1 },
  }) as ReadableStream
  const auth = { 'x-goog-api-key': key }
  const signal = AbortSignal.timeout(15 * 60_000)
  let remote: string | undefined
  const fail = (message: string) =>
    new HttpError(502, 'video_processing_failed', scrubToken(message, [key]))
  async function send(url: string, init: RequestInit) {
    const res = await request(url, { ...init, signal, redirect: 'error' })
    if (!res.ok)
      throw fail(`Gemini không nhận được video (HTTP ${res.status}).`)
    return res
  }
  try {
    if (!['video/mp4', 'video/quicktime'].includes(mime) || !size)
      throw new HttpError(
        400,
        'invalid_video',
        'Cần video MP4 hoặc MOV có dữ liệu.',
      )
    const start = await send(`${origin}/upload/v1beta/files`, {
      method: 'POST',
      headers: {
        ...auth,
        'Content-Type': 'application/json',
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(size),
        'X-Goog-Upload-Header-Content-Type': mime,
      },
      body: JSON.stringify({ file: { display_name: `Video ${mediaId}` } }),
    })
    const upload = new URL(start.headers.get('x-goog-upload-url') ?? '')
    if (
      upload.origin !== origin ||
      upload.username ||
      upload.password ||
      !upload.pathname.startsWith('/upload/')
    )
      throw fail('Địa chỉ tải lên Gemini không hợp lệ.')
    const init: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      headers: {
        'Content-Type': mime,
        'Content-Length': String(size),
        'X-Goog-Upload-Offset': '0',
        'X-Goog-Upload-Command': 'upload, finalize',
      },
      body,
      duplex: 'half',
    }
    const result = await send(upload.href, init)
    let file = z.object({ file: fileSchema }).parse(await result.json()).file
    remote = `${origin}/v1beta/${file.name}`
    while (file.state === 'PROCESSING') {
      await sleep(2000, undefined, { signal })
      file = fileSchema.parse(
        await (await send(remote, { method: 'GET', headers: auth })).json(),
      )
    }
    if (file.state !== 'ACTIVE' || file.uri !== remote)
      throw fail(
        'Gemini không xử lý được video này (file hỏng hoặc không phải MP4/MOV thật).',
      )
    return await generate({ mimeType: mime, fileUri: remote })
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw fail(
      signal.aborted
        ? 'Gemini xử lý video quá lâu.'
        : 'Không thể gửi hoặc đọc video trên Gemini.',
    )
  } finally {
    stream.destroy()
    if (remote) {
      try {
        const deleted = await request(remote, {
          method: 'DELETE',
          headers: auth,
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
        })
        if (!deleted.ok && deleted.status !== 404)
          console.warn('Không xóa được video tạm trên Gemini.', deleted.status)
      } catch {
        console.warn('Không kết nối được Gemini để xóa video tạm.')
      }
    }
  }
}
