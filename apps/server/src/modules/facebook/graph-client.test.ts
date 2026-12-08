import { describe, expect, it } from 'vitest'
import { createGraphClient } from './graph-client'
import { GraphError } from './graph-error'
import { GRAPH_VERSION } from './graph-version'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

describe('graph client', () => {
  it('get gọi đúng URL với access_token và params', async () => {
    let url = ''
    const client = createGraphClient({
      fetch: (async (u: string | URL | Request) => {
        url = String(u)
        return json({ data: [] })
      }) as typeof fetch,
    })
    const res = await client.get<{ data: unknown[] }>(
      '/me/accounts',
      { fields: 'id' },
      'T',
    )
    expect(res).toEqual({ data: [] })
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe(
      `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts`,
    )
    expect(parsed.searchParams.get('access_token')).toBe('T')
    expect(parsed.searchParams.get('fields')).toBe('id')
  })

  it('400 kèm lỗi => GraphError, không lộ token', async () => {
    const client = createGraphClient({
      fetch: (async () =>
        json(
          { error: { message: 'Invalid token T', code: 190 } },
          400,
        )) as typeof fetch,
    })
    const err = await client
      .get<never>('/me', {}, 'T')
      .catch((e: unknown) => e as GraphError)
    expect(err).toBeInstanceOf(GraphError)
    expect(err.kind).toBe('token')
    expect(String(err.message)).not.toContain('access_token=T')
  })

  it('body lỗi không phải JSON vẫn ra GraphError', async () => {
    const client = createGraphClient({
      fetch: (async () =>
        new Response('<html>bad gateway</html>', {
          status: 502,
        })) as typeof fetch,
    })
    const err = await client
      .get<never>('/me', {}, 'T')
      .catch((e: unknown) => e as GraphError)
    expect(err).toBeInstanceOf(GraphError)
    expect(err.kind).toBe('server')
  })

  it('timeout => GraphError network', async () => {
    const client = createGraphClient({
      timeoutMs: 10,
      fetch: ((_u: unknown, init?: RequestInit) =>
        new Promise((_res, rej) => {
          init?.signal?.addEventListener('abort', () =>
            rej(init.signal?.reason),
          )
        })) as typeof fetch,
    })
    const err = await client
      .get<never>('/me', {}, 'T')
      .catch((e: unknown) => e as GraphError)
    expect(err).toBeInstanceOf(GraphError)
    expect(err.kind).toBe('network')
  })

  it('post Record gửi form-urlencoded kèm access_token', async () => {
    let init: RequestInit | undefined
    let url = ''
    const client = createGraphClient({
      fetch: (async (u: string | URL | Request, i?: RequestInit) => {
        url = String(u)
        init = i
        return json({ id: '1' })
      }) as typeof fetch,
    })
    await client.post('/123/feed', { message: 'hi' }, 'T')
    expect(url).toBe(`https://graph.facebook.com/${GRAPH_VERSION}/123/feed`)
    expect(
      (init?.headers as Record<string, string> | undefined)?.['content-type'],
    ).toBe('application/x-www-form-urlencoded')
    const body = new URLSearchParams(String(init?.body))
    expect(body.get('access_token')).toBe('T')
    expect(body.get('message')).toBe('hi')
  })

  it('post FormData thêm access_token, host graph-video', async () => {
    let init: RequestInit | undefined
    let url = ''
    const client = createGraphClient({
      fetch: (async (u: string | URL | Request, i?: RequestInit) => {
        url = String(u)
        init = i
        return json({ id: '1' })
      }) as typeof fetch,
    })
    const fd = new FormData()
    fd.set('description', 'x')
    await client.post('/9/videos', fd, 'T', { host: 'graph-video' })
    expect(url).toBe(
      `https://graph-video.facebook.com/${GRAPH_VERSION}/9/videos`,
    )
    expect((init?.body as FormData | undefined)?.get('access_token')).toBe('T')
  })

  it('postRaw gửi nguyên body và headers', async () => {
    let init: RequestInit | undefined
    const client = createGraphClient({
      fetch: (async (_u: string | URL | Request, i?: RequestInit) => {
        init = i
        return json({ success: true })
      }) as typeof fetch,
    })
    const r = await client.postRaw('https://rupload.facebook.com/x', 'data', {
      offset: '0',
    })
    expect(r).toEqual({ success: true })
    expect(init?.method).toBe('POST')
    expect((init?.headers as Record<string, string> | undefined)?.offset).toBe(
      '0',
    )
  })
})

describe('graph client - độ bền', () => {
  it('200 với JSON hỏng => GraphError', async () => {
    const client = createGraphClient({
      fetch: (async () =>
        new Response('{oops', { status: 200 })) as typeof fetch,
    })
    const err = await client
      .get<never>('/me', {}, 'T')
      .catch((e: unknown) => e as GraphError)
    expect(err).toBeInstanceOf(GraphError)
    expect(err.kind).toBe('server')
  })

  it('200 body rỗng => GraphError', async () => {
    const client = createGraphClient({
      fetch: (async () => new Response('', { status: 200 })) as typeof fetch,
    })
    const err = await client
      .get<never>('/me', {}, 'T')
      .catch((e: unknown) => e as GraphError)
    expect(err).toBeInstanceOf(GraphError)
  })

  it('200 nhưng đọc body bị abort => GraphError network', async () => {
    const res = {
      ok: true,
      status: 200,
      text: async () => {
        throw new DOMException('aborted', 'TimeoutError')
      },
    } as unknown as Response
    const client = createGraphClient({
      fetch: (async () => res) as typeof fetch,
    })
    const err = await client
      .get<never>('/me', {}, 'T')
      .catch((e: unknown) => e as GraphError)
    expect(err).toBeInstanceOf(GraphError)
    expect(err.kind).toBe('network')
  })

  it('message chứa access_token=T bị che', async () => {
    const client = createGraphClient({
      fetch: (async () =>
        json(
          {
            error: {
              message: 'bad url ?access_token=SECRET123&x=1',
              code: 190,
            },
          },
          400,
        )) as typeof fetch,
    })
    const err = await client
      .get<never>('/me', {}, 'SECRET123')
      .catch((e: unknown) => e as GraphError)
    expect(err.message).not.toContain('SECRET123')
    expect(err.fbMessage).not.toContain('SECRET123')
  })

  it('Facebook echo token trần cũng bị che', async () => {
    const client = createGraphClient({
      fetch: (async () =>
        json(
          {
            error: {
              message: 'Invalid OAuth access token SECRET123 here',
              code: 190,
            },
          },
          400,
        )) as typeof fetch,
    })
    const err = await client
      .get<never>('/me', {}, 'SECRET123')
      .catch((e: unknown) => e as GraphError)
    expect(err.message).not.toContain('SECRET123')
    expect(err.fbMessage).not.toContain('SECRET123')
  })
})
