import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GraphError } from '../graph-error'
import { fakeGraph } from './fake-graph'
import { PublishError } from './publish-error'
import { publishReel } from './publish-reel'
import { UPLOAD_TIMEOUT_MS } from './types'

const p = join(mkdtempSync(join(tmpdir(), 'r-')), 'r.mp4')
writeFileSync(p, '12345')
const input = {
  pageId: 'P1',
  pageToken: 'tok',
  kind: 'reel' as const,
  content: 'd',
  media: [{ path: p, mime: 'video/mp4' }],
}
const clock = () => {
  let t = 0
  return {
    now: () => t,
    sleep: async (ms: number) => {
      t += ms
    },
  }
}

describe('publishReel', () => {
  it('thứ tự start, rupload, finish, poll đến ready', async () => {
    let polls = 0
    const { graph, calls } = fakeGraph((c) => {
      if (c.method === 'postRaw') return { success: true }
      if (c.method === 'get') {
        if (c.path === '/V1') {
          return {
            status: { video_status: ++polls < 3 ? 'processing' : 'ready' },
          }
        }
      }
      const b = c.body as Record<string, string>
      if (b?.upload_phase === 'start')
        return { video_id: 'V1', upload_url: 'https://rupload/V1' }
      return { success: true }
    })
    const r = await publishReel(graph, input, clock())
    expect(calls.slice(0, 3).map((c) => `${c.method}:${c.path}`)).toEqual([
      'post:/P1/video_reels',
      'postRaw:https://rupload/V1',
      'post:/P1/video_reels',
    ])
    expect(calls[1]?.opts).toEqual({ timeoutMs: UPLOAD_TIMEOUT_MS })
    expect(calls[1]?.body).toEqual({
      Authorization: 'OAuth tok',
      offset: '0',
      file_size: '5',
    })
    expect(calls[2]?.body).toEqual({
      upload_phase: 'finish',
      video_id: 'V1',
      video_state: 'PUBLISHED',
      description: 'd',
    })
    expect(polls).toBe(3)
    expect(r).toEqual({
      fbPostId: 'V1',
      permalink: 'https://www.facebook.com/V1',
      commentObjectId: 'V1',
    })
  })

  it('lỗi rupload => prepare', async () => {
    const { graph } = fakeGraph((c) => {
      if (c.method === 'postRaw') throw new GraphError('network', 'x')
      return { video_id: 'V1', upload_url: 'u' }
    })
    const e = await publishReel(graph, input, clock()).catch((x) => x)
    expect(e).toBeInstanceOf(PublishError)
    expect(e.phase).toBe('prepare')
  })

  it('lỗi finish => final', async () => {
    const { graph } = fakeGraph((c) => {
      if (c.method === 'postRaw') return {}
      const b = c.body as Record<string, string>
      if (b.upload_phase === 'finish') throw new GraphError('server', 'x')
      return { video_id: 'V1', upload_url: 'u' }
    })
    const e = await publishReel(graph, input, clock()).catch((x) => x)
    expect(e.phase).toBe('final')
  })

  it('poll lỗi/timeout không làm hỏng target', async () => {
    const { graph, calls } = fakeGraph((c) => {
      if (c.method === 'postRaw') return {}
      if (c.method === 'get') throw new GraphError('network', 'x')
      const b = c.body as Record<string, string>
      return b.upload_phase === 'start'
        ? { video_id: 'V1', upload_url: 'u' }
        : { success: true }
    })
    const r = await publishReel(graph, input, clock())
    expect(r.fbPostId).toBe('V1')
    expect(calls.some((c) => c.method === 'get')).toBe(true)
  })

  it('timeout 10 phút khi luôn processing', async () => {
    const { graph, calls } = fakeGraph((c) => {
      if (c.method === 'postRaw') return {}
      if (c.method === 'get') return { status: { video_status: 'processing' } }
      const b = c.body as Record<string, string>
      return b.upload_phase === 'start'
        ? { video_id: 'V1', upload_url: 'u' }
        : { success: true }
    })
    await publishReel(graph, input, clock())
    expect(calls.filter((c) => c.method === 'get').length).toBeLessThanOrEqual(
      121,
    )
  })
})
