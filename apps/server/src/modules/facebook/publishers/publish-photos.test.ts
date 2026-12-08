import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GraphError } from '../graph-error'
import { fakeGraph } from './fake-graph'
import { PublishError } from './publish-error'
import { publishPhotos } from './publish-photos'
import { UPLOAD_TIMEOUT_MS } from './types'

const dir = mkdtempSync(join(tmpdir(), 'ph-'))
const mk = (n: string) => {
  const p = join(dir, n)
  writeFileSync(p, 'img')
  return { path: p, mime: 'image/jpeg' }
}
const base = { pageId: 'P1', pageToken: 'tok', kind: 'photos' as const }

describe('publishPhotos', () => {
  it('3 ảnh: 3 lời gọi published=false rồi feed attached_media', async () => {
    let n = 0
    const { graph, calls } = fakeGraph((c) => {
      if (c.method === 'get') return { permalink_url: 'u' }
      if (c.path === '/P1/photos') return { id: `ph${++n}` }
      return { id: 'P1_5' }
    })
    const r = await publishPhotos(graph, {
      ...base,
      content: 'cap',
      media: [mk('a'), mk('b'), mk('c')],
    })
    const posts = calls.filter((c) => c.method === 'post')
    expect(posts.map((c) => c.path)).toEqual([
      '/P1/photos',
      '/P1/photos',
      '/P1/photos',
      '/P1/feed',
    ])
    expect((posts[0]?.body as FormData | undefined)?.get('published')).toBe(
      'false',
    )
    expect(posts[3]?.body).toEqual({
      message: 'cap',
      'attached_media[0]': JSON.stringify({ media_fbid: 'ph1' }),
      'attached_media[1]': JSON.stringify({ media_fbid: 'ph2' }),
      'attached_media[2]': JSON.stringify({ media_fbid: 'ph3' }),
    })
    expect(r.fbPostId).toBe('P1_5')
    expect(r.commentObjectId).toBe('P1_5')
  })

  it('upload ảnh dùng timeout dài', async () => {
    const { graph, calls } = fakeGraph((c) =>
      c.method === 'get'
        ? { permalink_url: 'u' }
        : { id: 'ph', post_id: 'P1_7' },
    )
    await publishPhotos(graph, { ...base, content: '', media: [mk('a')] })
    await publishPhotos(graph, {
      ...base,
      content: '',
      media: [mk('a'), mk('b')],
    })
    const uploads = calls.filter(
      (c) => c.method === 'post' && c.path === '/P1/photos',
    )
    expect(uploads).toHaveLength(3)
    for (const u of uploads)
      expect(u.opts).toEqual({ timeoutMs: UPLOAD_TIMEOUT_MS })
  })

  it('lỗi ảnh thứ 2 => prepare', async () => {
    const { graph } = fakeGraph((_c, i) => {
      if (i === 1) throw new GraphError('network', 'x')
      return { id: 'ph' }
    })
    const e = await publishPhotos(graph, {
      ...base,
      content: '',
      media: [mk('a'), mk('b'), mk('c')],
    }).catch((x) => x)
    expect(e).toBeInstanceOf(PublishError)
    expect(e.phase).toBe('prepare')
  })

  it('lỗi feed cuối => final', async () => {
    const { graph } = fakeGraph((c) => {
      if (c.path === '/P1/feed') throw new GraphError('server', 'x')
      return { id: 'ph' }
    })
    const e = await publishPhotos(graph, {
      ...base,
      content: '',
      media: [mk('a'), mk('b')],
    }).catch((x) => x)
    expect(e.phase).toBe('final')
  })

  it('1 ảnh: một lời gọi photos FormData, dùng post_id', async () => {
    const { graph, calls } = fakeGraph((c) =>
      c.method === 'get'
        ? { permalink_url: 'u' }
        : { id: 'ph', post_id: 'P1_7' },
    )
    const r = await publishPhotos(graph, {
      ...base,
      content: 'cap',
      media: [mk('a')],
    })
    const posts = calls.filter((c) => c.method === 'post')
    expect(posts).toHaveLength(1)
    const fd = posts[0]?.body as FormData
    expect(fd).toBeInstanceOf(FormData)
    expect(fd.get('source')).toBeInstanceOf(Blob)
    expect(fd.get('caption')).toBe('cap')
    expect(r.fbPostId).toBe('P1_7')
    expect(r.commentObjectId).toBe('P1_7')
  })

  it('file không đọc được => prepare/other', async () => {
    const { graph, calls } = fakeGraph()
    const e = await publishPhotos(graph, {
      ...base,
      content: '',
      media: [{ path: join(dir, 'nope'), mime: 'image/jpeg' }],
    }).catch((x) => x)
    expect(e.phase).toBe('prepare')
    expect(e.cause.kind).toBe('other')
    expect(calls).toHaveLength(0)
  })
})
