import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { serveWeb } from './serve-web'

function setup() {
  const dist = mkdtempSync(join(tmpdir(), 'web-'))
  mkdirSync(join(dist, 'assets'))
  writeFileSync(join(dist, 'index.html'), '<html>trang chu</html>')
  writeFileSync(join(dist, 'assets', 'a.js'), 'console.log(1)')
  const app = new Hono()
  app.get('/api/co', (c) => c.json({ ok: true }))
  serveWeb(app, dist)
  app.notFound((c) => c.json({ error: { code: 'not_found' } }, 404))
  return app
}

describe('serveWeb', () => {
  it('phục vụ file tĩnh, fallback SPA, và giữ 404 JSON cho /api', async () => {
    const app = setup()
    const js = await app.request('/assets/a.js')
    expect(await js.text()).toBe('console.log(1)')
    expect(js.headers.get('content-type')).toContain('javascript')

    const spa = await app.request('/hang-doi')
    expect(await spa.text()).toBe('<html>trang chu</html>')

    const miss = await app.request('/api/khong-co')
    expect(miss.status).toBe(404)
    expect(await miss.json()).toEqual({ error: { code: 'not_found' } })
  })
})
