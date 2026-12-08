import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { errorHandler } from '../../lib/http-error'
import type { MediaCleanup } from './cleanup'
import type { MediaRepository, MediaRow } from './media.repository'
import { mediaRoutes } from './media.routes'
import { createMediaService } from './media.service'

const MB = 1024 * 1024
let dir: string
let rows: MediaRow[]

function makeApp() {
  const repo: MediaRepository = {
    insert: async (r) => {
      const row: MediaRow = { ...r, id: `id-${rows.length + 1}` }
      rows.push(row)
      return row
    },
    get: async (id) => rows.find((r) => r.id === id) ?? null,
  }
  const svc = createMediaService({ repo, mediaDir: dir })
  const app = new Hono()
  app.route('/api/media', mediaRoutes(svc, {} as MediaCleanup))
  app.onError(errorHandler)
  return app
}

function form(bytes: Uint8Array, type: string, name = 'a.png') {
  const fd = new FormData()
  fd.append('file', new Blob([bytes as BlobPart], { type }), name)
  return fd
}

async function allFiles(d: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name)
    if (e.isDirectory()) out.push(...(await allFiles(p)))
    else out.push(p)
  }
  return out
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'media-test-'))
  rows = []
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('POST /api/media', () => {
  it('ảnh 12 MB trả 413 và không còn file dở', async () => {
    const app = makeApp()
    const res = await app.request('/api/media?purpose=image', {
      method: 'POST',
      body: form(new Uint8Array(12 * MB), 'image/png'),
    })
    expect(res.status).toBe(413)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'too_large',
    )
    expect(await allFiles(dir)).toEqual([])
    expect(rows).toHaveLength(0)
  })

  it('ảnh hợp lệ trả 200 và file nằm ở <yyyy-mm>/<uuid>.png', async () => {
    const app = makeApp()
    const res = await app.request('/api/media?purpose=image', {
      method: 'POST',
      body: form(new Uint8Array(1000).fill(1), 'image/png'),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      id: string
      kind: string
      warnings: string[]
    }
    expect(body.kind).toBe('image')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.path).toMatch(/^\d{4}-\d{2}\/[0-9a-f-]{36}\.png$/)
    const files = await allFiles(dir)
    expect(files).toHaveLength(1)
    expect((await stat(files[0] as string)).size).toBe(1000)

    const got = await app.request(`/api/media/${body.id}/file`)
    expect(got.status).toBe(200)
    expect(got.headers.get('content-type')).toBe('image/png')
    expect((await got.arrayBuffer()).byteLength).toBe(1000)
  })

  it('mime không hỗ trợ trả 400 và xoá file', async () => {
    const app = makeApp()
    const res = await app.request('/api/media?purpose=image', {
      method: 'POST',
      body: form(new Uint8Array(100), 'image/gif', 'a.gif'),
    })
    expect(res.status).toBe(400)
    expect(
      ((await res.json()) as { error: { message: string } }).error.message,
    ).toBeTruthy()
    expect(await allFiles(dir)).toEqual([])
    expect(rows).toHaveLength(0)
  })

  it('thiếu hoặc sai purpose trả 400', async () => {
    const app = makeApp()
    for (const q of ['', '?purpose=zzz']) {
      const res = await app.request(`/api/media${q}`, {
        method: 'POST',
        body: form(new Uint8Array(10), 'image/png'),
      })
      expect(res.status).toBe(400)
    }
  })

  it('không có file hoặc nhiều file trả 400', async () => {
    const app = makeApp()
    const empty = await app.request('/api/media?purpose=image', {
      method: 'POST',
      body: new FormData(),
    })
    expect(empty.status).toBe(400)
    const two = form(new Uint8Array(10), 'image/png')
    two.append(
      'file',
      new Blob([new Uint8Array(10)], { type: 'image/png' }),
      'b.png',
    )
    const res = await app.request('/api/media?purpose=image', {
      method: 'POST',
      body: two,
    })
    expect(res.status).toBe(400)
    expect(await allFiles(dir)).toEqual([])
  })

  it('GET file id lạ trả 404', async () => {
    const app = makeApp()
    expect((await app.request('/api/media/nope/file')).status).toBe(404)
  })

  it('upload bị ngắt giữa chừng thì xoá file dở', async () => {
    const repo: MediaRepository = {
      insert: async () => rows[0] as MediaRow,
      get: async () => null,
    }
    const svc = createMediaService({ repo, mediaDir: dir })
    const body = new PassThrough()
    const p = svc.upload({
      contentType: 'multipart/form-data; boundary=XX',
      body,
      purpose: 'image',
    })
    body.write(
      '--XX\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n',
    )
    body.write(Buffer.alloc(5000, 1))
    await new Promise((r) => setTimeout(r, 50))
    body.destroy(new Error('abort'))
    await expect(p).rejects.toMatchObject({ status: 400 })
    expect(await allFiles(dir)).toEqual([])
    expect(rows).toHaveLength(0)
  })
})

describe('qua node-server thật', () => {
  async function withServer(fn: (base: string) => Promise<void>) {
    const server = serve({
      fetch: makeApp().fetch,
      port: 0,
      hostname: '127.0.0.1',
    })
    await new Promise((r) => server.once('listening', r))
    const { port } = server.address() as AddressInfo
    try {
      await fn(`http://127.0.0.1:${port}`)
    } finally {
      ;(server as { closeAllConnections?: () => void }).closeAllConnections?.()
      await new Promise((r) => server.close(r))
    }
  }

  it('ảnh hợp lệ trả 200 và file nằm trên đĩa', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/api/media?purpose=image`, {
        method: 'POST',
        body: form(new Uint8Array(2000).fill(2), 'image/png'),
      })
      expect(res.status).toBe(200)
      const files = await allFiles(dir)
      expect(files).toHaveLength(1)
      expect((await stat(files[0] as string)).size).toBe(2000)
    })
  })

  it('ảnh 12 MB trả 413 và không còn file', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/api/media?purpose=image`, {
        method: 'POST',
        body: form(new Uint8Array(12 * MB), 'image/png'),
      })
      expect(res.status).toBe(413)
      expect(await allFiles(dir)).toEqual([])
    })
  })
})
