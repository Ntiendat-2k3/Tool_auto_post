import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fakeGraph } from './fake-graph'
import {
  deleteScheduled,
  scheduleOnFb,
  updateScheduled,
} from './schedule-on-fb'

const AT = new Date('2026-12-08T12:00:00Z')
const SEC = String(AT.getTime() / 1000)
const base = { pageId: 'P1', pageToken: 'tok', media: [] as never[], at: AT }

const dir = mkdtempSync(join(tmpdir(), 'sch-'))
const mk = (n: string) => {
  const p = join(dir, n)
  writeFileSync(p, 'img')
  return { path: p, mime: 'image/jpeg' }
}

describe('scheduleOnFb', () => {
  it('text: một lời gọi feed published=false, scheduled_publish_time đúng giây', async () => {
    const { graph, calls } = fakeGraph((c) =>
      c.method === 'post' ? { id: 'P1_9' } : { permalink_url: 'https://fb/x' },
    )
    const r = await scheduleOnFb(graph, {
      ...base,
      kind: 'text',
      content: 'hi',
    })
    expect(calls[0]).toMatchObject({
      method: 'post',
      path: '/P1/feed',
      body: {
        message: 'hi',
        published: 'false',
        scheduled_publish_time: SEC,
      },
    })
    expect(r).toEqual({ fbPostId: 'P1_9', permalink: 'https://fb/x' })
  })

  it('photos: ảnh hẹn giờ rồi feed attached_media hẹn giờ', async () => {
    let n = 0
    const { graph, calls } = fakeGraph((c) => {
      if (c.method === 'get') return {}
      if (c.path === '/P1/photos') return { id: `ph${++n}` }
      return { id: 'P1_5' }
    })
    const r = await scheduleOnFb(graph, {
      ...base,
      kind: 'photos',
      content: 'cap',
      media: [mk('a'), mk('b')],
    })
    const posts = calls.filter((c) => c.method === 'post')
    const form = posts[0]?.body as FormData
    expect(form.get('published')).toBe('false')
    expect(form.get('scheduled_publish_time')).toBe(SEC)
    expect(posts[2]).toMatchObject({
      path: '/P1/feed',
      body: {
        published: 'false',
        scheduled_publish_time: SEC,
        'attached_media[0]': '{"media_fbid":"ph1"}',
        'attached_media[1]': '{"media_fbid":"ph2"}',
      },
    })
    expect(r.fbPostId).toBe('P1_5')
  })
})

describe('updateScheduled / deleteScheduled', () => {
  it('sửa nội dung và giờ: POST /{id}; xoá: DELETE /{id}', async () => {
    const { graph, calls } = fakeGraph(() => ({ success: true }))
    await updateScheduled(graph, 'P1_9', 'tok', { message: 'mới', at: AT })
    await deleteScheduled(graph, 'P1_9', 'tok')
    expect(calls).toEqual([
      expect.objectContaining({
        method: 'post',
        path: '/P1_9',
        body: { message: 'mới', scheduled_publish_time: SEC },
      }),
      { method: 'delete', path: '/P1_9', token: 'tok' },
    ])
  })
})
