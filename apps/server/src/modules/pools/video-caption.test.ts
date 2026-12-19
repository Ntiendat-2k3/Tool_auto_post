import { Readable } from 'node:stream'
import { expect, it, vi } from 'vitest'
import { errorHandler } from '../../lib/http-error'
import { captionAiRoutes } from './caption-ai.routes'
import { createCaptionAiService } from './caption-ai.service'

const mediaId = 'ec81fee1-5f98-4ec6-8d59-257e087d46a7'
const host = 'https://generativelanguage.googleapis.com'
const uri = `${host}/v1beta/files/abc`
const key = 'private-key'
function setup(
  mime = 'video/mp4',
  uploadUrl = `${host}/upload/v1beta/files?upload_id=xyz`,
) {
  const calls: { url: string; init: RequestInit }[] = []
  const stream = Readable.from([Buffer.from('movie')])
  const openFile = vi.fn(async () => ({
    stream: stream as import('node:fs').ReadStream,
    mime,
    size: 5,
  }))
  const responses = [
    new Response(null, { headers: { 'x-goog-upload-url': uploadUrl } }),
    Response.json({ file: { name: 'files/abc', uri, state: 'ACTIVE' } }),
    Response.json({
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              { text: JSON.stringify({ captions: ['Chèo thuyền #bien'] }) },
            ],
          },
        },
      ],
    }),
    Response.json({}),
  ]
  const request = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    if (calls.length === 2)
      expect(await new Response(init.body).text()).toBe('movie')
    return responses.shift() ?? new Response(null, { status: 500 })
  })
  const service = createCaptionAiService({
    settings: {
      getGeminiConfig: async () => ({
        apiKey: key,
        model: 'flash',
        source: 'settings',
      }),
    },
    pools: { get: async () => null, listItems: async () => [] },
    request,
  })
  const app = captionAiRoutes(service, { openFile }).onError(errorHandler)
  const send = (id = mediaId) =>
    app.request('/video', {
      method: 'POST',
      body: JSON.stringify({
        mediaId: id,
        prompt: 'Giọng vui',
        generateHashtags: true,
      }),
    })
  return { send, calls, openFile, responses, stream }
}

it('uploads the selected video, waits until active and deletes the remote copy', async () => {
  const { send, calls, openFile, responses } = setup()
  responses.splice(
    1,
    0,
    Response.json({ file: { name: 'files/abc', uri, state: 'PROCESSING' } }),
  )
  responses[2] = Response.json({ name: 'files/abc', uri, state: 'ACTIVE' })
  const res = await send()
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ mediaId, text: 'Chèo thuyền #bien' })
  expect(openFile).toHaveBeenCalledWith(mediaId)
  expect(calls.map((c) => c.url)).toEqual([
    `${host}/upload/v1beta/files`,
    `${host}/upload/v1beta/files?upload_id=xyz`,
    uri,
    `${host}/v1beta/models/flash:generateContent`,
    uri,
  ])
  for (const [i, c] of calls.entries()) {
    expect(c.url).not.toContain(key)
    if (i !== 1)
      expect(new Headers(c.init.headers).get('x-goog-api-key')).toBe(key)
    expect(c.init.redirect).toBe('error')
  }
  const body = JSON.parse(String(calls[3]?.init.body))
  expect(body.contents[0].parts[0].fileData).toEqual({
    mimeType: 'video/mp4',
    fileUri: uri,
  })
  expect(body.contents[0].parts[1].text).toContain('Giọng vui')
  expect(calls.at(-1)?.init.method).toBe('DELETE')
})
it('rejects arbitrary paths and non-video files before contacting Gemini', async () => {
  const { send, calls, openFile, stream } = setup('image/png')
  expect((await send('../../.env')).status).toBe(400)
  expect(openFile).not.toHaveBeenCalled()
  expect((await send()).status).toBe(400)
  expect(calls).toHaveLength(0)
  expect(stream.destroyed).toBe(true)
})
it('rejects off-origin upload destinations', async () => {
  const { send, calls } = setup('video/mp4', 'https://example.org/upload')
  expect((await send()).status).toBe(502)
  expect(calls).toHaveLength(1)
})
it('deletes the upload even if generation is blocked and never echoes credentials', async () => {
  const { send, calls, responses } = setup()
  responses[2] = Response.json({
    promptFeedback: { blockReason: 'SAFETY' },
    error: key,
  })
  const res = await send()
  expect(res.status).toBe(502)
  expect(await res.text()).not.toContain(key)
  expect(calls.at(-1)?.init.method).toBe('DELETE')
})
it('does not generate from a failed upload', async () => {
  const { send, calls, responses } = setup()
  responses[1] = Response.json({ file: { name: 'files/abc', state: 'FAILED' } })
  expect((await send()).status).toBe(502)
  expect(calls.map((c) => c.init.method)).toEqual(['POST', 'POST', 'DELETE'])
})
