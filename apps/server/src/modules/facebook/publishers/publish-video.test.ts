import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GraphError } from '../graph-error'
import { fakeGraph } from './fake-graph'
import { PublishError } from './publish-error'
import { publishVideo } from './publish-video'
import { UPLOAD_TIMEOUT_MS } from './types'

const p = join(mkdtempSync(join(tmpdir(), 'v-')), 'v.mp4')
writeFileSync(p, 'vid')
const input = {
  pageId: 'P1',
  pageToken: 'tok',
  kind: 'video' as const,
  content: 'd',
  media: [{ path: p, mime: 'video/mp4' }],
}

describe('publishVideo', () => {
  it('một lời gọi graph-video, permalink theo video_id', async () => {
    const { graph, calls } = fakeGraph(() => ({ id: 'V9' }))
    const r = await publishVideo(graph, input)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.path).toBe('/P1/videos')
    expect(calls[0]?.opts).toEqual({
      host: 'graph-video',
      timeoutMs: UPLOAD_TIMEOUT_MS,
    })
    const fd = calls[0]?.body as FormData
    expect(fd.get('description')).toBe('d')
    expect(fd.get('source')).toBeInstanceOf(Blob)
    expect(r).toEqual({
      fbPostId: 'V9',
      permalink: 'https://www.facebook.com/V9',
      commentObjectId: 'V9',
    })
  })

  it('lỗi => final', async () => {
    const { graph } = fakeGraph(() => {
      throw new GraphError('server', 'x')
    })
    const e = await publishVideo(graph, input).catch((x) => x)
    expect(e).toBeInstanceOf(PublishError)
    expect(e.phase).toBe('final')
  })
})

describe('publishVideo file thiếu', () => {
  it('prepare và không gọi graph', async () => {
    const { graph, calls } = fakeGraph()
    const e = await publishVideo(graph, {
      ...input,
      media: [{ path: `${p}.missing`, mime: 'video/mp4' }],
    }).catch((x) => x)
    expect(e).toBeInstanceOf(PublishError)
    expect(e.phase).toBe('prepare')
    expect(calls).toHaveLength(0)
  })
})
