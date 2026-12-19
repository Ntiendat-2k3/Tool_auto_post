import { generateCaptionsBody } from '@tap/shared'
import { expect, it, vi } from 'vitest'
import { createCaptionAiService } from './caption-ai.service'

const input = generateCaptionsBody.parse({ prompt: 'demo', textCase: 'AA' })
function setup(reply: unknown, bio = false) {
  const request = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json(reply),
  )
  const svc = createCaptionAiService({
    request,
    settings: {
      getGeminiConfig: async () => ({
        apiKey: 'private',
        model: 'model',
        source: 'env' as const,
      }),
    },
    pools: {
      get: async () =>
        bio
          ? { kind: 'bio', strategy: 'random' }
          : { kind: 'caption', strategy: 'sequential' },
      listItems: async () => [{ text: 'old', seq: 8 }],
    },
  })
  return { svc, request }
}
const response = (text: string) => ({
  candidates: [{ content: { parts: [{ text }] } }],
})
it('kiểm tra quyền tạo nội dung thực tế bằng một yêu cầu ngắn', async () => {
  const { svc, request } = setup(response('{"captions":["OK"]}'))
  await svc.testConnection()
  expect(request).toHaveBeenCalledWith(
    'https://generativelanguage.googleapis.com/v1beta/models/model:generateContent',
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ 'x-goog-api-key': 'private' }),
    }),
  )
  expect(await svc.getStatus()).toEqual({
    ready: true,
    model: 'model',
    source: 'env',
  })
})
it('báo model không khả dụng mà không đưa nội dung lỗi từ Google vào log', async () => {
  const { svc, request } = setup({})
  request.mockResolvedValueOnce(new Response('private', { status: 404 }))
  await expect(svc.testConnection()).rejects.toMatchObject({
    code: 'gemini_model_unavailable',
    message: expect.stringContaining('404'),
  })
})
it('parses fenced output and detects existing and repeated text', async () => {
  const { svc, request } = setup(
    response('```json\n{"captions":["old","new","NEW","{a|b}"]}\n```'),
  )
  const out = await svc.generate({ ...input, poolId: 'pool' })
  expect(out).toMatchObject({
    duplicateRiskCount: 2,
    nextSeq: 9,
    candidates: [
      { text: 'OLD', duplicateRisk: true },
      { duplicateRisk: false },
      { duplicateRisk: true },
      { hasSpintax: true },
    ],
  })
  const first = request.mock.calls[0]
  if (!first) throw new Error('No request')
  const [url, init] = first
  expect(init.headers).toMatchObject({ 'x-goog-api-key': 'private' })
  expect(String(init.body)).not.toContain('private')
  expect(url).toMatch(/models\/model:generateContent$/)
  expect(
    JSON.parse(String(init.body)).generationConfig.responseSchema.required,
  ).toEqual(['captions'])
})
it('caps bio at 255', async () => {
  const { svc } = setup(
    response(JSON.stringify({ captions: ['a'.repeat(256)] })),
    true,
  )
  expect(
    await svc.generate({ ...input, poolId: 'pool', maxLength: 500 }),
  ).toMatchObject({ nextSeq: null, candidates: [{ overLimit: true }] })
})
it.each([
  response('bad'),
  { promptFeedback: { blockReason: 'SAFETY' } },
  { candidates: [{ finishReason: 'SAFETY' }] },
])('rejects invalid output', async (reply) => {
  await expect(setup(reply).svc.generate(input)).rejects.toMatchObject({
    status: 502,
    code: 'gemini_invalid_response',
  })
})
it('rejects malformed HTTP JSON before parsing Gemini candidates', async () => {
  const { svc, request } = setup({})
  request.mockResolvedValueOnce(new Response('{"candidates":'))
  await expect(svc.generate(input)).rejects.toMatchObject({
    status: 502,
    code: 'gemini_invalid_response',
  })
})
it('redacts network errors', async () => {
  const { svc, request } = setup({})
  request.mockRejectedValueOnce(new Error('network failed private'))
  await expect(svc.testConnection()).rejects.toMatchObject({
    status: 502,
    message: expect.not.stringContaining('private'),
  })
})
