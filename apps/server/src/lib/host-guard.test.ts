import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { hostGuard } from './host-guard'

const app = new Hono()
app.use('*', hostGuard({ allowedHosts: ['127.0.0.1:3000', 'localhost:5173'] }))
app.get('/x', (c) => c.json({ ok: true }))
app.post('/x', (c) => c.json({ ok: true }))
app.delete('/x', (c) => c.json({ ok: true }))

const host = '127.0.0.1:3000'

async function code(res: Response) {
  return ((await res.json()) as { error?: { code: string } }).error?.code
}

describe('hostGuard', () => {
  it('Host lạ bị chặn 403', async () => {
    const res = await app.request('/x', { headers: { host: 'evil.example' } })
    expect(res.status).toBe(403)
    expect(await code(res)).toBe('forbidden_host')
  })

  it('GET với Host hợp lệ qua', async () => {
    const res = await app.request('/x', { headers: { host } })
    expect(res.status).toBe(200)
  })

  it('POST với Origin lạ bị chặn', async () => {
    const res = await app.request('/x', {
      method: 'POST',
      headers: { host, origin: 'https://evil.example' },
    })
    expect(res.status).toBe(403)
    expect(await code(res)).toBe('forbidden_origin')
  })

  it('POST với Origin null hoặc không đọc được bị chặn', async () => {
    for (const origin of ['null', 'not a url']) {
      const res = await app.request('/x', {
        method: 'DELETE',
        headers: { host, origin },
      })
      expect(res.status).toBe(403)
    }
  })

  it('POST cùng origin qua', async () => {
    const res = await app.request('/x', {
      method: 'POST',
      headers: { host, origin: 'http://127.0.0.1:3000' },
    })
    expect(res.status).toBe(200)
  })

  it('POST không có Origin qua', async () => {
    const res = await app.request('/x', { method: 'POST', headers: { host } })
    expect(res.status).toBe(200)
  })

  it('GET với Origin lạ vẫn qua (chỉ chặn ghi)', async () => {
    const res = await app.request('/x', {
      headers: { host, origin: 'https://evil.example' },
    })
    expect(res.status).toBe(200)
  })
})
