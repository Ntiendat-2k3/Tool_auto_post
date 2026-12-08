import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ApiError, http } from './http'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('http', () => {
  it('ném ApiError với status và code khi server trả lỗi', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { code: 'x', message: 'm' } }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    )
    const err = (await http('/api/x').catch((e: unknown) => e)) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(500)
    expect(err.code).toBe('x')
    expect(err.message).toBe('m')
  })

  it('ném ApiError status 0, code network khi fetch bị reject', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')))
    const err = (await http('/api/x').catch((e: unknown) => e)) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(0)
    expect(err.code).toBe('network')
  })

  it('validate JSON bằng schema khi được truyền', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ a: 1 }))),
    )
    await expect(
      http('/api/x', { schema: z.object({ a: z.number() }) }),
    ).resolves.toEqual({ a: 1 })
  })

  it('json: đặt Content-Type và stringify body', async () => {
    const f = vi.fn().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', f)
    await http('/api/x', { method: 'PUT', json: { a: 1 } })
    const init = f.mock.calls[0]?.[1] as RequestInit
    expect(init.body).toBe('{"a":1}')
    expect(new Headers(init.headers).get('content-type')).toBe(
      'application/json',
    )
  })
})
