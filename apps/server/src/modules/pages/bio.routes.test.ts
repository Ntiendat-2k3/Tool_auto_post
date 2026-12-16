import { expect, it, vi } from 'vitest'
import { errorHandler } from '../../lib/http-error'
import { bioRoutes } from './bio.routes'

it('validates requests and binds single page scope', async () => {
  const startBatch = vi.fn().mockResolvedValue({ id: 'b' })
  const app = bioRoutes({ startBatch } as never).onError(errorHandler)
  for (const path of ['/apply', '/undo', '/page/a'])
    expect(
      (await app.request(path, { method: 'POST', body: '{}' })).status,
    ).toBe(400)
  expect(
    (
      await app.request('/page/a', {
        method: 'POST',
        body: JSON.stringify({ mode: 'single', about: 'ok' }),
      })
    ).ok,
  ).toBe(true)
  expect(startBatch).toHaveBeenCalledWith({
    scope: 'page',
    pageId: 'a',
    mode: 'single',
    about: 'ok',
  })
})
