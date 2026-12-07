import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { describe, expect, it, vi } from 'vitest'
import { errorHandler, HttpError } from './http-error'

function build(thrower: () => never) {
  return new Hono().get('/boom', () => thrower()).onError(errorHandler)
}

describe('errorHandler', () => {
  it('giữ status và code của HttpError', async () => {
    const res = await build(() => {
      throw new HttpError(409, 'conflict', 'x')
    }).request('/boom')
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({
      error: { code: 'conflict', message: 'x' },
    })
  })

  it('giữ status của HTTPException (400 -> bad_request)', async () => {
    const res = await build(() => {
      throw new HTTPException(400, { message: 'bad' })
    }).request('/boom')
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: { code: 'bad_request', message: 'bad' },
    })
  })

  it('HTTPException 413 -> too_large', async () => {
    const res = await build(() => {
      throw new HTTPException(413, { message: 'big' })
    }).request('/boom')
    expect(res.status).toBe(413)
    expect((await res.json()).error.code).toBe('too_large')
  })

  it('lỗi thường -> 500 internal', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await build(() => {
      throw new Error('oops')
    }).request('/boom')
    spy.mockRestore()
    expect(res.status).toBe(500)
    expect((await res.json()).error.code).toBe('internal')
  })
})
