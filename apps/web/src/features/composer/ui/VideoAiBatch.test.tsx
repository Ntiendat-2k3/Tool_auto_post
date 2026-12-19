import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { CreatePost, PostDraft } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import * as api from '../composer.api'
import { VideoAiBatch } from './VideoAiBatch'

vi.mock('../../settings/settings.api', () => ({
  useCaptionAiStatus: () => ({ data: { ready: true, model: 'flash' } }),
}))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
function setup(onPendingChange = vi.fn()) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  const files = ['a.mp4', 'b.mp4'].map(
    (name) => new File(['movie'], name, { type: 'video/mp4' }),
  )
  const upload = vi.spyOn(api, 'uploadMedia').mockImplementation(async (f) => ({
    id: f.name,
    kind: 'video',
    warnings: [],
  }))
  const generate = vi
    .spyOn(api, 'generateVideoCaption')
    .mockImplementation(async (input) => ({
      mediaId: input.mediaId,
      text: `AI ${input.mediaId}`,
    }))
  vi.spyOn(api, 'previewPost').mockImplementation(async (d: PostDraft) => [
    {
      pageId: 'p1',
      scheduledAt: d.schedule.mode === 'at' ? d.schedule.at : '',
      renderedContent: d.content,
      renderedComment: null,
    },
  ])
  const create = vi
    .spyOn(api, 'createPost')
    .mockImplementation(async (d: CreatePost) => ({
      postId: d.content,
      targetIds: ['t'],
    }))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoAiBatch
        onPendingChange={onPendingChange}
        pages={[
          {
            id: 'p1',
            name: 'Trang A',
            status: 'active',
            groupId: null,
            publishMode: 'tool',
            pictureUrl: null,
            rule: null,
          },
        ]}
      />
    </QueryClientProvider>,
  )
  fireEvent.change(screen.getByLabelText('Chọn video'), { target: { files } })
  fireEvent.click(screen.getByLabelText('Trang A'))
  fireEvent.change(screen.getByLabelText(/Bắt đầu/), {
    target: { value: '2099-01-01T10:00' },
  })
  return { upload, generate, create }
}
it('keeps all files local until consent, binds edits to one media and spaces scheduled posts', async () => {
  const pending = vi.fn()
  const { create, upload } = setup(pending)
  expect(pending).toHaveBeenLastCalledWith(true)
  expect(upload).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Tạo caption' }))
  await screen.findByDisplayValue('AI b.mp4')
  expect(create).not.toHaveBeenCalled()
  fireEvent.change(screen.getByDisplayValue('AI a.mp4'), {
    target: { value: 'Đã sửa' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Lên lịch 2 video' }))
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(pending).toHaveBeenLastCalledWith(false))
  expect(
    create.mock.calls.map(([d]) => [
      d.mediaIds,
      d.content,
      d.pageIds,
      d.targets[0]?.scheduledAt,
    ]),
  ).toEqual([
    [['a.mp4'], 'Đã sửa', ['p1'], '2099-01-01T03:00:00.000Z'],
    [['b.mp4'], 'AI b.mp4', ['p1'], '2099-01-01T03:30:00.000Z'],
  ])
})
it('isolates failed video, queues successful rows automatically and retries without reupload or duplicate scheduling', async () => {
  const { create, generate, upload } = setup()
  generate.mockRejectedValueOnce(new Error('Lỗi phân tích'))
  fireEvent.click(screen.getByLabelText(/Tự lên lịch/))
  fireEvent.click(
    screen.getByRole('button', { name: 'Tạo caption và lên lịch' }),
  )
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
  expect(create.mock.calls[0]?.[0].mediaIds).toEqual(['b.mp4'])
  fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }))
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  expect(create.mock.calls[1]?.[0].mediaIds).toEqual(['a.mp4'])
  expect(upload).toHaveBeenCalledTimes(2)
})
it('rejects mismatched AI responses and prevents accidental posting', async () => {
  const { create, generate } = setup()
  generate.mockResolvedValueOnce({ mediaId: 'other', text: 'Wrong' })
  fireEvent.click(screen.getByRole('button', { name: 'Tạo caption' }))
  await screen.findByDisplayValue('AI b.mp4')
  expect(screen.queryByDisplayValue('Wrong')).toBeNull()
  expect(screen.getByText(/không khớp/i)).toBeTruthy()
  expect(create).not.toHaveBeenCalled()
})

it('retries a failed rewrite without scheduling the previous caption', async () => {
  const { create, generate } = setup()
  fireEvent.click(screen.getByRole('button', { name: 'Tạo caption' }))
  await screen.findByDisplayValue('AI b.mp4')
  generate.mockRejectedValueOnce(new Error('Thử lại sau'))
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Viết lại' })[0] as HTMLElement,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }))
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(4))
  expect(create).not.toHaveBeenCalled()
})
it('does not repeat a post after an ambiguous server failure', async () => {
  const { create } = setup()
  create.mockRejectedValueOnce(new Error('network'))
  fireEvent.click(screen.getByLabelText(/Tự lên lịch/))
  fireEvent.click(
    screen.getByRole('button', { name: 'Tạo caption và lên lịch' }),
  )
  await screen.findByText(/Kiểm tra Hàng đợi/)
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull()
})
