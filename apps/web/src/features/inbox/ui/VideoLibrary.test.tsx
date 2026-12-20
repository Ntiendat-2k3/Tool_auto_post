import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Route as inboxRoute } from '../../../routes/thu-muc-nhap'
import { fixRoute } from '../../alerts/alerts.api'
import type { InboxRecent } from '../inbox.api'
import { VideoLibrary } from './VideoLibrary'

const clip = {
  id: 'a991eb84-1d5a-4063-a4d3-f3a8eef08001',
  mediaId: 'a991eb84-1d5a-4063-a4d3-f3a8eef08002',
  available: true,
  filename: 'Biển.mp4',
  folder: 'group_Du lịch',
  pageId: 'p1',
  pageName: 'Khám phá',
  caption: 'Mùa hè',
  captionSource: 'gemini',
  reason: null,
  status: 'queued',
  targetId: 'a991eb84-1d5a-4063-a4d3-f3a8eef08003',
  renderedContent: 'Mùa hè https://example.org',
  scheduledAt: '2026-12-18T08:30:00.000Z',
  durationSec: 73,
  createdAt: '2026-12-18T02:30:00.000Z',
}
function library(items: unknown[], total = items.length) {
  return {
    items,
    total,
    pages: [{ id: 'p1', name: 'Khám phá' }],
    counts: {
      all: total,
      processing: 0,
      needs_caption: 0,
      draft: 0,
      scheduled: total,
      published: 0,
      failed: 0,
    },
  }
}

function mount(
  list: (params: URLSearchParams) => unknown,
  recent: InboxRecent[] = [],
) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }))
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const { pathname, searchParams } = new URL(url, 'http://localhost')
      if (pathname.endsWith('/caption'))
        return Response.json({
          caption: 'Biển xanh',
          scheduledAt: '2026-12-20T01:00:00.000Z',
          note: null,
        })
      if (pathname.endsWith('/approve'))
        return Response.json({ scheduledAt: '2026-12-20T01:30:00.000Z' })
      if (pathname.endsWith('/unapprove'))
        return Response.json({ status: 'draft' })
      if (pathname === '/api/inbox/videos/remove')
        return Response.json({ removed: 1, skipped: 0 })
      if (pathname === '/api/inbox/videos')
        return Response.json(list(searchParams))
      if (pathname === '/api/inbox')
        return Response.json({
          dir: 'D:/inbox',
          folders: [{ name: 'Travel', pageOrGroup: 'page', pendingFiles: 3 }],
          recent,
          legacyFiles: ['Travel/old.mp4'],
        })
      return Response.json([])
    }),
  )
  render(
    <QueryClientProvider client={client}>
      <VideoLibrary />
    </QueryClientProvider>,
  )
  return client
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Kho nội dung', () => {
  it('cột trạng thái: chọn Duyệt cho video chờ duyệt thì gọi duyệt, không mở chi tiết', async () => {
    mount(() => library([{ ...clip, status: 'draft', scheduledAt: null }]))
    const select = await screen.findByRole('combobox', {
      name: `Trạng thái duyệt ${clip.filename}`,
    })
    expect(screen.getByText('Chờ duyệt')).toBeTruthy()
    fireEvent.mouseDown(select)
    fireEvent.click(await screen.findByText('Duyệt'))
    await vi.waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        `/api/inbox/videos/${clip.id}/approve`,
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('video đã duyệt có thể bỏ duyệt', async () => {
    mount(() => library([clip]))
    const select = await screen.findByRole('combobox', {
      name: `Trạng thái duyệt ${clip.filename}`,
    })
    fireEvent.mouseDown(select)
    fireEvent.click(await screen.findByText('Bỏ duyệt'))
    await vi.waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        `/api/inbox/videos/${clip.id}/unapprove`,
        expect.objectContaining({ method: 'POST' }),
      ),
    )
  })

  it('chọn video để xóa, không chọn video đang xử lý và chỉ gửi sau xác nhận', async () => {
    mount(() =>
      library([
        clip,
        {
          ...clip,
          id: crypto.randomUUID(),
          filename: 'Bận.mp4',
          status: 'analyzing',
        },
      ]),
    )
    fireEvent.click(
      await screen.findByRole('checkbox', { name: /Chọn tất cả video/ }),
    )
    expect(
      (
        screen.getByRole('checkbox', {
          name: 'Chọn Bận.mp4',
        }) as HTMLInputElement
      ).disabled,
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Xóa khỏi kho (1)' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/Biển.mp4/)).toBeTruthy()
    expect(dialog.queryByText(/Bận.mp4/)).toBeNull()
    fireEvent.click(dialog.getByRole('button', { name: 'Quay lại' }))
    expect(
      vi
        .mocked(fetch)
        .mock.calls.some(([url]) => String(url).includes('/remove')),
    ).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Xóa khỏi kho (1)' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Xóa 1 video' }))
    await vi.waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(
            ([url, init]) =>
              String(url).includes('/videos/remove') &&
              init?.body === JSON.stringify({ videoIds: [clip.id] }),
          ),
      ).toBe(true),
    )
  })

  it('mở đúng bài lỗi trong Hàng đợi và làm nổi bật trang nhận', async () => {
    mount(() =>
      library([{ ...clip, status: 'failed', reason: 'Đăng bài thất bại.' }]),
    )
    fireEvent.click(await screen.findByText('Biển.mp4'))
    const detail = within(await screen.findByRole('dialog'))
    expect(
      detail
        .getByRole('link', { name: /Mở trong Hàng đợi/ })
        .getAttribute('href'),
    ).toBe(`/hang-doi?targetId=${clip.targetId}`)
    expect(detail.getByText('Khám phá').tagName).toBe('STRONG')
  })

  it('AI lỗi thì nhắc sửa caption rồi duyệt', async () => {
    mount(() =>
      library([
        {
          ...clip,
          status: 'draft',
          captionSource: 'filename',
          scheduledAt: null,
        },
      ]),
    )
    fireEvent.click(await screen.findByText('Biển.mp4'))
    expect(
      within(await screen.findByRole('dialog')).getByText(/Chưa có caption AI/),
    ).toBeTruthy()
  })

  it('đưa liên kết cảnh báo và địa chỉ thư mục cũ về kho', () => {
    expect(fixRoute('/inbox')).toBe('/kho-noi-dung')
    expect(() => inboxRoute.options.beforeLoad?.({} as never)).toThrow(
      expect.objectContaining({
        options: expect.objectContaining({
          to: '/kho-noi-dung',
          replace: true,
        }),
      }),
    )
  })

  it('giữ caption từ tên file khi trình duyệt không đọc được video', async () => {
    mount(() =>
      library([
        {
          ...clip,
          caption: 'Biển',
          captionSource: 'filename',
          reason: 'Gemini không xử lý được video.',
        },
      ]),
    )
    fireEvent.click(await screen.findByText('Biển.mp4'))
    const detail = within(await screen.findByRole('dialog'))
    fireEvent.error(detail.getByLabelText('Biển.mp4'))
    expect(detail.getByText(/Không phát được video/)).toBeTruthy()
    expect(detail.getByDisplayValue('Biển')).toBeTruthy()
    expect(detail.getByText('Gemini không xử lý được video.')).toBeTruthy()
  })

  it('chỉ tải video khi mở dòng và giữ đúng caption theo ID khi cập nhật', async () => {
    let finished = false
    const first = {
      ...clip,
      id: 'a991eb84-1d5a-4063-a4d3-f3a8eef08004',
      mediaId: null,
      available: false,
      caption: 'Bài cũ',
      renderedContent: null,
      targetId: null,
    }
    const client = mount(() =>
      library([
        first,
        finished
          ? clip
          : {
              ...clip,
              status: 'analyzing',
              caption: null,
              captionSource: null,
              renderedContent: null,
              targetId: null,
              scheduledAt: null,
            },
      ]),
    )
    const table = await screen.findByRole('table')
    expect(screen.queryByRole('tab')).toBeNull()
    expect(table.querySelector('img, video')).toBeNull()
    const row = within(table).getByText(/Gemini đang đọc video/)
    fireEvent.click(row)
    const detail = within(await screen.findByRole('dialog'))
    const video = document.querySelector('video')
    expect(video?.getAttribute('src')).toBe(
      '/api/media/a991eb84-1d5a-4063-a4d3-f3a8eef08002/file',
    )
    expect(video?.autoplay).toBe(false)
    finished = true
    await client.invalidateQueries()
    expect(await detail.findByDisplayValue('Mùa hè')).toBeTruthy()
    expect(detail.getByText('Mùa hè https://example.org')).toBeTruthy()
    expect(detail.getByText(/18\/12\/2026 15:30/)).toBeTruthy()
    expect(detail.getByText('Khám phá')).toBeTruthy()
    expect(detail.getByText('Chờ đăng')).toBeTruthy()
    expect(document.querySelector('video')).toBe(video)
  })

  it('cho đọc caption khi video đã dọn, không có trình phát hỏng', async () => {
    mount(() => library([{ ...clip, available: false }]))
    fireEvent.click(await screen.findByText('Biển.mp4'))
    const detail = within(await screen.findByRole('dialog'))
    expect(detail.getByText('Đã dọn video')).toBeTruthy()
    expect(detail.getByDisplayValue('Mùa hè')).toBeTruthy()
    expect(document.querySelector('video')).toBeNull()
  })

  it('tiếp tục cập nhật chi tiết khi trạng thái mới không còn khớp bộ lọc', async () => {
    let done = false
    const client = mount((params) => {
      if (params.get('id') === clip.id) return library([clip])
      if (params.get('group') !== 'processing' || done) return library([])
      return library([
        {
          ...clip,
          status: 'analyzing',
          caption: null,
          captionSource: null,
          renderedContent: null,
        },
      ])
    })
    fireEvent.click(await screen.findByRole('button', { name: /Đang xử lý/ }))
    fireEvent.click(await screen.findByText('Biển.mp4'))
    const detail = within(await screen.findByRole('dialog'))
    expect(detail.getByText('Đang phân tích')).toBeTruthy()
    done = true
    await client.invalidateQueries()
    expect(await detail.findByDisplayValue('Mùa hè')).toBeTruthy()
    expect(detail.getByText('Chờ đăng')).toBeTruthy()
    expect(screen.getByText(/Không tìm thấy video/)).toBeTruthy()
  })

  it('phân trang 20 dòng, lọc lại từ trang 1 và xóa lọc khi trống', async () => {
    const requests: URLSearchParams[] = []
    mount((params) => {
      requests.push(params)
      if (params.get('pageId')) return library([])
      if (params.get('page') === '2')
        return library([{ ...clip, filename: 'Đảo.mov' }], 21)
      return library(
        Array.from({ length: 20 }, (_, i) => ({
          ...clip,
          id: crypto.randomUUID(),
          filename: `${i}.mov`,
        })),
        21,
      )
    })
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('row')).toHaveLength(21)
    fireEvent.click(screen.getByRole('button', { name: 'Trang 2' }))
    expect(await screen.findByText('Đảo.mov')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Trang 3' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Trang nhận'), {
      target: { value: 'p1' },
    })
    expect(await screen.findByText(/Không tìm thấy video/)).toBeTruthy()
    expect(requests.at(-1)?.get('page')).toBe('1')
    fireEvent.click(screen.getByText('Xóa bộ lọc'))
    expect(await screen.findByText('0.mov')).toBeTruthy()
  })

  it('mở thiết lập 3 mục và giữ ô tìm kiếm khi đóng', async () => {
    mount(() => library([clip]))
    await screen.findByText('Biển.mp4')
    fireEvent.change(screen.getByLabelText('Tìm tên file hoặc caption'), {
      target: { value: 'biển' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Thiết lập$/ }))
    expect(await screen.findByRole('tab', { name: 'Theo trang' })).toBeTruthy()
    fireEvent.click(screen.getByText('Thư mục nhập'))
    expect(await screen.findByText('Đổi thư mục')).toBeTruthy()
    fireEvent.click(screen.getByText('Link & Spintax'))
    expect(await screen.findByText(/Định dạng link/)).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Đóng thiết lập kho'))
    expect(
      (screen.getByLabelText('Tìm tên file hoặc caption') as HTMLInputElement)
        .value,
    ).toBe('biển')
  })

  it('sửa caption rồi lưu, báo lịch đăng mới', async () => {
    mount(() => library([{ ...clip, status: 'draft', scheduledAt: null }]))
    fireEvent.click(await screen.findByText('Biển.mp4'))
    const detail = within(await screen.findByRole('dialog'))
    fireEvent.change(detail.getByLabelText('Nội dung caption'), {
      target: { value: 'Biển xanh' },
    })
    fireEvent.click(detail.getByRole('button', { name: 'Lưu caption' }))
    expect(await detail.findByText(/hẹn đăng lúc/)).toBeTruthy()
    expect(
      vi
        .mocked(fetch)
        .mock.calls.some(
          ([url, init]) =>
            String(url).endsWith(`/videos/${clip.id}/caption`) &&
            init?.method === 'PATCH' &&
            init?.body === JSON.stringify({ text: 'Biển xanh' }),
        ),
    ).toBe(true)
  })
  it('chỉ cách nhập khi trống và giữ dữ liệu gần nhất khi mất mạng', async () => {
    let state = 0
    const client = mount(() => {
      if (state === 2) throw new Error('offline')
      return library(state === 0 ? [] : [clip])
    })
    expect(await screen.findByText(/Kho chưa có video/)).toBeTruthy()
    expect(screen.getByText('D:/inbox')).toBeTruthy()
    state++
    await client.invalidateQueries()
    expect(await screen.findByText('Biển.mp4')).toBeTruthy()
    state++
    await client.invalidateQueries()
    expect(
      await screen.findByText(/Không tải được danh sách video/),
    ).toBeTruthy()
    expect(screen.getByText('Biển.mp4')).toBeTruthy()
  })
})
