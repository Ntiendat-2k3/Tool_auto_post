import { healthResponseSchema } from '@tap/shared'
import { describe, expect, it } from 'vitest'
import { createApp } from './app'
import { createHealthService } from './modules/health/health.service'

const app = createApp({
  health: createHealthService({ pingDb: async () => {} }),
  allowedHosts: ['127.0.0.1:3000'],
})

const headers = { host: '127.0.0.1:3000' }

describe('app', () => {
  it('GET /api/health trả 200 đúng schema', async () => {
    const res = await app.request('/api/health', { headers })
    expect(res.status).toBe(200)
    expect(healthResponseSchema.safeParse(await res.json()).success).toBe(true)
  })

  it('Host lạ bị chặn trước mọi route', async () => {
    const res = await app.request('/api/health', {
      headers: { host: 'evil.example' },
    })
    expect(res.status).toBe(403)
  })

  it('route lạ trả 404 dạng error', async () => {
    const res = await app.request('/api/khong-co', { headers })
    expect(res.status).toBe(404)
    const body = (await res.json()) as { error: { code: string } }
    expect(body.error.code).toBe('not_found')
  })
})
