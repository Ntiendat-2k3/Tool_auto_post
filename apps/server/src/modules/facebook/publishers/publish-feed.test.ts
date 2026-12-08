import { describe, expect, it } from 'vitest'
import { GraphError } from '../graph-error'
import { fakeGraph } from './fake-graph'
import { PublishError } from './publish-error'
import { publishFeed } from './publish-feed'

const base = { pageId: 'P1', pageToken: 'tok', media: [] as never[] }

describe('publishFeed', () => {
  it('link: đúng một lời gọi feed', async () => {
    const { graph, calls } = fakeGraph((c) =>
      c.method === 'post' ? { id: 'P1_9' } : { permalink_url: 'https://fb/x' },
    )
    const r = await publishFeed(graph, {
      ...base,
      kind: 'link',
      content: 'hi',
      linkUrl: 'https://a.b',
    })
    expect(calls[0]).toMatchObject({
      method: 'post',
      path: '/P1/feed',
      body: { message: 'hi', link: 'https://a.b' },
      token: 'tok',
    })
    expect(calls.filter((c) => c.method === 'post')).toHaveLength(1)
    expect(r).toEqual({
      fbPostId: 'P1_9',
      permalink: 'https://fb/x',
      commentObjectId: 'P1_9',
    })
  })

  it('text: không gửi link; lỗi permalink => null', async () => {
    const { graph, calls } = fakeGraph((c) => {
      if (c.method === 'get') throw new GraphError('other', 'x')
      return { id: 'P1_1' }
    })
    const r = await publishFeed(graph, { ...base, kind: 'text', content: 'a' })
    expect(calls[0]?.body).toEqual({ message: 'a' })
    expect(r.permalink).toBeNull()
  })

  it('lỗi feed => PublishError final', async () => {
    const { graph } = fakeGraph(() => {
      throw new GraphError('token', 'bad')
    })
    const e = await publishFeed(graph, {
      ...base,
      kind: 'text',
      content: 'a',
    }).catch((x) => x)
    expect(e).toBeInstanceOf(PublishError)
    expect(e.phase).toBe('final')
    expect(e.cause.kind).toBe('token')
  })
})
