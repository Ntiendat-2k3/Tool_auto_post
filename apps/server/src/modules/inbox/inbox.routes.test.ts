import type { VideoFilters } from '@tap/shared'
import { Hono } from 'hono'
import { expect, it, vi } from 'vitest'
import { errorHandler } from '../../lib/http-error'
import { inboxRoutes } from './inbox.routes'

function setup() {
  const list = {
    items: [],
    total: 0,
    pages: [],
    counts: {
      all: 0,
      processing: 0,
      needs_caption: 0,
      draft: 0,
      scheduled: 0,
      published: 0,
      failed: 0,
    },
  }
  const videos = vi.fn(async (_filters: VideoFilters) => list)
  const app = new Hono()
    .route('/api/inbox', inboxRoutes({ videos } as never))
    .onError(errorHandler)
  return { app, videos, list }
}

it('trả lịch sử khi inbox trống, mặc định trang đầu và bỏ qua bộ lọc trống', async () => {
  const { app, videos, list } = setup()
  const result = await app.request('/api/inbox/videos?q=&pageId=&group=')
  expect(result.status).toBe(200)
  expect(await result.json()).toEqual(list)
  expect(videos).toHaveBeenCalledWith({ page: 1 })
})

it('chuyển số trang và các bộ lọc đã chọn cùng lúc', async () => {
  const { app, videos } = setup()
  const result = await app.request(
    '/api/inbox/videos?page=2&q=+Tết+&pageId=123&group=scheduled',
  )
  expect(result.status).toBe(200)
  expect(videos).toHaveBeenCalledWith({
    page: 2,
    q: 'Tết',
    pageId: '123',
    group: 'scheduled',
  })
})

it('tìm theo ID video khi mở chi tiết', async () => {
  const { app, videos } = setup()
  const id = 'b3d50ca1-baf1-4c59-a5b5-dfb2b164e8dd'
  const result = await app.request(`/api/inbox/videos?id=${id}`)
  expect(result.status).toBe(200)
  expect(videos).toHaveBeenCalledWith({ page: 1, id })
})

it.each(['page=0', 'page=1.2', 'page=x', 'group=ai', 'id=abc'])(
  'từ chối bộ lọc không hợp lệ %s trước khi đọc kho',
  async (query) => {
    const { app, videos } = setup()
    const res = await app.request(`/api/inbox/videos?${query}`)
    expect(res.status).toBe(400)
    expect(videos).not.toHaveBeenCalled()
  },
)

it('duyệt và bỏ duyệt caption của video', async () => {
  const approveVideo = vi.fn(async () => ({
    scheduledAt: '2026-12-20T01:30:00.000Z',
  }))
  const unapproveVideo = vi.fn(async () => ({ status: 'draft' }))
  const app = new Hono()
    .route('/api/inbox', inboxRoutes({ approveVideo, unapproveVideo } as never))
    .onError(errorHandler)
  const id = '7f9c2a4e-1b3d-4c5e-8f6a-0b1c2d3e4f5a'
  const ok = await app.request(`/api/inbox/videos/${id}/approve`, {
    method: 'POST',
  })
  expect(await ok.json()).toEqual({ scheduledAt: '2026-12-20T01:30:00.000Z' })
  expect(approveVideo).toHaveBeenCalledWith(id)
  await app.request(`/api/inbox/videos/${id}/unapprove`, { method: 'POST' })
  expect(unapproveVideo).toHaveBeenCalledWith(id)
})
