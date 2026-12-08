import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GraphError } from '../graph-error'
import { fakeGraph } from './fake-graph'
import {
  deleteScheduled,
  ScheduleWindowError,
  scheduleOnFb,
  updateScheduled,
} from './schedule-on-fb'

const AT = new Date('2026-12-08T12:00:00Z')
const SEC = String(AT.getTime() / 1000)
const base = { pageId: 'P1', pageToken: 'tok', media: [] as never[], at: AT }
/** Đồng hồ giả: 2 giờ trước giờ hẹn. */
const clock = { now: () => AT.getTime() - 2 * 3_600_000 }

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
    const r = await scheduleOnFb(
      graph,
      {
        ...base,
        kind: 'text',
        content: 'hi',
      },
      clock,
    )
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
    const r = await scheduleOnFb(
      graph,
      {
        ...base,
        kind: 'photos',
        content: 'cap',
        media: [mk('a'), mk('b')],
      },
      clock,
    )
    const posts = calls.filter((c) => c.method === 'post')
    for (const p of posts.slice(0, 2)) {
      const form = p.body as FormData
      expect(form.get('published')).toBe('false')
      expect(form.get('temporary')).toBe('true')
      expect(form.get('scheduled_publish_time')).toBeNull()
    }
    expect(posts[2]).toMatchObject({
      path: '/P1/feed',
      body: {
        published: 'false',
        scheduled_publish_time: SEC,
        unpublished_content_type: 'SCHEDULED',
        'attached_media[0]': '{"media_fbid":"ph1"}',
        'attached_media[1]': '{"media_fbid":"ph2"}',
      },
    })
    expect(r.fbPostId).toBe('P1_5')
  })

  it('photos: ảnh 2/2 upload lỗi thì xoá ảnh 1 (best effort), không ảnh nào mang giờ hẹn', async () => {
    let n = 0
    const { graph, calls } = fakeGraph((c) => {
      if (c.path === '/P1/photos' && ++n === 2)
        throw new GraphError('server', 'boom')
      if (c.path === '/P1/photos') return { id: 'ph1' }
      return { success: true }
    })
    await expect(
      scheduleOnFb(
        graph,
        { ...base, kind: 'photos', content: 'cap', media: [mk('a'), mk('b')] },
        clock,
      ),
    ).rejects.toMatchObject({ phase: 'prepare' })
    const uploads = calls.filter((c) => c.path === '/P1/photos')
    expect(uploads).toHaveLength(2)
    for (const u of uploads)
      expect((u.body as FormData).get('scheduled_publish_time')).toBeNull()
    expect(calls.filter((c) => c.method === 'delete')).toEqual([
      { method: 'delete', path: '/ph1', token: 'tok' },
    ])
    expect(calls.some((c) => c.path === '/P1/feed')).toBe(false)
  })

  it('giờ hẹn còn ≤ 10 phút ngay trước lời gọi hẹn giờ: ScheduleWindowError, không gọi feed', async () => {
    const { graph, calls } = fakeGraph(() => ({ id: 'x' }))
    await expect(
      scheduleOnFb(
        graph,
        { ...base, kind: 'text', content: 'hi' },
        { now: () => AT.getTime() - 9 * 60_000 },
      ),
    ).rejects.toBeInstanceOf(ScheduleWindowError)
    expect(calls).toHaveLength(0)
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
