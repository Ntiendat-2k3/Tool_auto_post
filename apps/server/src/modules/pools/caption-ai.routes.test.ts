import { expect, it } from 'vitest'
import { errorHandler } from '../../lib/http-error'
import { captionAiRoutes } from './caption-ai.routes'
import { createCaptionAiService } from './caption-ai.service'

it('reports missing configuration and validates requests', async () => {
  const app = captionAiRoutes(
    createCaptionAiService({
      settings: {
        getGeminiConfig: async () => ({
          apiKey: null,
          model: 'demo',
          source: 'none',
        }),
      },
      pools: { get: async () => null, listItems: async () => [] },
    }),
  ).onError(errorHandler)
  expect(await (await app.request('/status')).json()).toEqual({
    ready: false,
    model: 'demo',
    source: 'none',
  })
  expect(
    (await app.request('/generate', { method: 'POST', body: '{}' })).status,
  ).toBe(400)
  expect((await app.request('/test', { method: 'POST' })).status).toBe(400)
  expect((await app.request('/pools/bad/context')).status).toBe(400)
})
