import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { http } from '../../../shared/lib/http'
import { BioBatchModal } from './BioBatchModal'
import { BioHistoryDrawer } from './BioHistoryDrawer'

vi.mock('../../../shared/lib/http', () => ({ http: vi.fn() }))
vi.mock('../../pools/pools.api', () => ({
  usePools: () => ({
    data: [
      { kind: 'bio', id: 'k', name: 'Kho A' },
      { kind: 'caption', id: 'c', name: 'Caption' },
    ],
  }),
}))
const batch = {
  id: 'b',
  status: 'completed',
  totalCount: 2,
  doneCount: 2,
  failedCount: 0,
  undoneCount: 0,
  createdAt: '2026-12-16',
  items: [null, ''].map((previousAbout, i) => ({
    id: String(i),
    pageName: `Page ${i}`,
    status: 'succeeded',
    previousAbout,
    nextAbout: 'Mới',
  })),
}
function show(node: ReactNode) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  const client = new QueryClient()
  render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
  return client
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('chặn quá 255 ký tự và gửi đúng trang', async () => {
  vi.mocked(http).mockResolvedValue(batch)
  show(
    <BioBatchModal
      target={{ scope: 'page', pageId: 'p', name: 'Page' }}
      onClose={vi.fn()}
    />,
  )
  const input = screen.getByRole('textbox')
  const apply = screen.getByRole('button', { name: 'Áp dụng' })
  fireEvent.change(input, { target: { value: 'x'.repeat(256) } })
  expect(screen.getByText('256/255')).toBeTruthy()
  expect(apply.hasAttribute('disabled')).toBe(true)
  fireEvent.change(input, { target: { value: 'x'.repeat(255) } })
  fireEvent.click(apply)
  await waitFor(() =>
    expect(http).toHaveBeenCalledWith(
      '/api/page-bio/page/p',
      expect.objectContaining({
        method: 'POST',
        json: { mode: 'single', about: 'x'.repeat(255) },
      }),
    ),
  )
})
it('chọn kho bio và cập nhật tiến độ tới khi hoàn tất', async () => {
  let reads = 0
  vi.mocked(http).mockImplementation(async (path) =>
    path.endsWith('/b') && ++reads > 1
      ? batch
      : {
          ...batch,
          status: 'running',
          doneCount: 0,
          items: batch.items.map((item, i) =>
            i === 0 ? item : { ...item, status: 'pending' },
          ),
        },
  )
  const client = show(
    <BioBatchModal
      target={{ scope: 'pages', pageIds: ['a', 'b'] }}
      onClose={vi.fn()}
    />,
  )
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  fireEvent.click(screen.getByText('Chọn kho'))
  expect(screen.queryByText('Caption')).toBeNull()
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'k' } })
  fireEvent.click(screen.getByText('Áp dụng'))
  await screen.findByText('Đang chạy')
  expect(screen.getByText(/1\/2 trang/)).toBeTruthy()
  invalidate.mockClear()
  expect(http).toHaveBeenCalledWith(
    '/api/page-bio/apply',
    expect.objectContaining({
      method: 'POST',
      json: { mode: 'pool', poolId: 'k', scope: 'pages', pageIds: ['a', 'b'] },
    }),
  )
  await screen.findByText('Hoàn tất', {}, { timeout: 8000 })
  expect(screen.getByText('Page 0')).toBeTruthy()
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['pages'] })
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['bio-batches'] })
})
it.each([
  ['queued', 'succeeded', 'succeeded', '0/2 trang · 0 lỗi · 0 đã hoàn tác'],
  ['running', 'undone', 'succeeded', '1/2 trang · 0 lỗi · 1 đã hoàn tác'],
  ['running', 'undo_failed', 'succeeded', '1/2 trang · 1 lỗi · 0 đã hoàn tác'],
  ['completed', 'undone', 'undo_failed', '2/2 trang · 1 lỗi · 1 đã hoàn tác'],
  ['undone', 'undone', 'undone', '2/2 trang · 0 lỗi · 2 đã hoàn tác'],
])('tiến độ hoàn tác %s (%s, %s)', async (status, first, second, expected) => {
  const detail = {
    ...batch,
    status,
    totalCount: 3,
    failedCount: 1,
    items: [first, second, 'failed'].map((state, i) => ({
      ...batch.items[0],
      id: String(i),
      status: state,
    })),
  }
  vi.mocked(http).mockImplementation(async (path) =>
    path.endsWith('/batches') ? [detail] : detail,
  )
  show(<BioHistoryDrawer onClose={vi.fn()} />)
  fireEvent.click(await screen.findByText(/3 trang/))
  await screen.findByText(expected, { exact: false })
})
it('phân biệt tiểu sử rỗng với không đọc được và xác nhận hoàn tác', async () => {
  vi.mocked(http).mockImplementation(async (path) =>
    path.endsWith('/batches') ? [batch] : batch,
  )
  show(<BioHistoryDrawer onClose={vi.fn()} />)
  fireEvent.click(await screen.findByText(/2 trang/))
  await screen.findByText('Không đọc được')
  expect(screen.getByText('Trống')).toBeTruthy()
  fireEvent.click(screen.getByText('Hoàn tác cả mẻ'))
  await screen.findByText(/ghi đè.*chỉnh sửa mới/)
  fireEvent.click(await screen.findByText('Xác nhận'))
  await waitFor(() =>
    expect(http).toHaveBeenCalledWith(
      '/api/page-bio/undo',
      expect.objectContaining({ method: 'POST', json: { batchId: 'b' } }),
    ),
  )
})
