import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PageDto, TargetDto } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as groupsApi from '../../pages/groups.api'
import * as pagesHook from '../../pages/use-pages'
import * as queueApi from '../queue.api'
import { QueueTable } from './QueueTable'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

const mediaUuid = '44444444-4444-4444-8444-444444444441'

const sampleTargets: TargetDto[] = [
  {
    id: 't-1',
    postId: 'p-1',
    pageId: 'pg-1',
    pageName: 'Trang Đã Đăng',
    kind: 'text',
    scheduledAt: '2026-12-09T01:00:00.000Z',
    originalScheduledAt: '2026-12-09T01:00:00.000Z',
    status: 'published',
    attempts: 1,
    renderedContent: 'Bài viết đã lên sóng',
    renderedComment: 'Bình luận 1',
    comments: [
      {
        id: 'c-1',
        targetId: 't-1',
        orderIndex: 0,
        text: 'Bình luận 1',
        mediaId: mediaUuid,
        mediaUrl: `/api/media/${mediaUuid}/file`,
        status: 'posted',
        fbCommentId: 'fb_1',
        postedAt: '2026-12-09T01:01:00.000Z',
        errorCode: null,
        errorMessage: null,
      },
      {
        id: 'c-2',
        targetId: 't-1',
        orderIndex: 1,
        text: 'Bình luận 2',
        mediaId: null,
        mediaUrl: null,
        status: 'failed',
        fbCommentId: null,
        postedAt: null,
        errorCode: 'rate_limit',
        errorMessage: 'Bị giới hạn tốc độ',
      },
    ],
    fbPostId: '100_200',
    permalink: 'https://fb.com/100_200',
    errorCode: null,
    errorMessage: null,
    commentWarning: 'Đã đăng 1/2 comment; 1 lỗi: Bị giới hạn tốc độ',
    publishedAt: '2026-12-09T01:00:30.000Z',
    note: null,
  },
]

const samplePages: PageDto[] = [
  {
    id: 'pg-1',
    name: 'Trang Đã Đăng',
    pictureUrl: null,
    status: 'active',
    publishMode: 'tool',
    groupId: null,
    rule: null,
  },
]

function renderWithQuery(filter: queueApi.TargetFilter = {}) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <QueueTable filter={filter} onFilterChange={vi.fn()} />
    </QueryClientProvider>,
  )
}

describe('QueueTable', () => {
  it('xóa bài đã tích chỉ sau xác nhận, bỏ qua bài đang đăng và giữ bài chưa chọn', async () => {
    const first = sampleTargets[0]
    if (!first) throw new Error('Thiếu dữ liệu bài mẫu')
    const rows: TargetDto[] = [
      first,
      { ...first, id: 't-2', status: 'publishing' },
      { ...first, id: 't-3', status: 'queued' },
    ]
    vi.spyOn(queueApi, 'fetchTargets').mockResolvedValue(rows)
    vi.spyOn(pagesHook, 'usePages').mockReturnValue({
      data: samplePages,
    } as ReturnType<typeof pagesHook.usePages>)
    vi.spyOn(groupsApi, 'useGroups').mockReturnValue({
      data: [],
    } as unknown as ReturnType<typeof groupsApi.useGroups>)
    const remove = vi
      .spyOn(queueApi, 'removeFromQueue')
      .mockResolvedValue({ removed: 1, skipped: 0 })
    renderWithQuery()
    fireEvent.click(await screen.findByRole('checkbox', { name: /Chọn .*t-1/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Chọn .*t-2/ }))
    fireEvent.click(screen.getByRole('button', { name: /Xóa khỏi hàng đợi/ }))
    expect(await screen.findByText(/1 bài đang đăng/)).toBeTruthy()
    expect(remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
    expect(remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Xóa khỏi hàng đợi/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Xóa 1 bài' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith(['t-1']))
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /Xóa khỏi hàng đợi/ }),
      ).toBeNull(),
    )
  })

  it('lọc đúng ID từ kho và mở toàn bộ nội dung bài lỗi', async () => {
    const target = sampleTargets[0]
    if (!target) throw new Error('Thiếu dữ liệu bài mẫu')
    const fetch = vi.spyOn(queueApi, 'fetchTargets').mockResolvedValue([
      {
        ...target,
        status: 'failed',
        renderedContent: 'Dòng đầu\nDòng sau',
        errorMessage: 'Lỗi video',
      },
    ])
    vi.spyOn(pagesHook, 'usePages').mockReturnValue({
      data: samplePages,
    } as ReturnType<typeof pagesHook.usePages>)
    vi.spyOn(groupsApi, 'useGroups').mockReturnValue({
      data: [],
    } as unknown as ReturnType<typeof groupsApi.useGroups>)
    renderWithQuery({ targetId: target.id })
    expect(await screen.findByText(/Dòng sau/)).toBeTruthy()
    expect(screen.getByText(/Lỗi video/)).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith(
      expect.objectContaining({ targetId: target.id }),
    )
    expect(screen.queryByLabelText('Lọc theo trạng thái')).toBeNull()
  })

  it('hiển thị tiến độ comment, số ảnh, lỗi và cho chọn bài published để mở BackfillCommentModal', async () => {
    vi.spyOn(queueApi, 'fetchTargets').mockResolvedValue(sampleTargets)
    vi.spyOn(pagesHook, 'usePages').mockReturnValue({
      data: samplePages,
    } as ReturnType<typeof pagesHook.usePages>)
    vi.spyOn(groupsApi, 'useGroups').mockReturnValue({
      data: [],
    } as unknown as ReturnType<typeof groupsApi.useGroups>)
    const backfillSpy = vi
      .spyOn(queueApi, 'backfillComments')
      .mockResolvedValue({
        queued: 1,
        skipped: 0,
        skippedReasons: {},
        targetIds: ['t-1'],
      })

    renderWithQuery()

    expect(await screen.findByText('1/2 đã comment')).toBeTruthy()
    expect(screen.getByText('1 ảnh')).toBeTruthy()
    expect(screen.getByText('1 lỗi')).toBeTruthy()

    const checkbox = screen.getByRole('checkbox', {
      name: /Chọn Trang Đã Đăng/,
    })
    fireEvent.click(checkbox)

    const backfillBtn = screen.getByRole('button', {
      name: /Rải bù comment/,
    })
    expect((backfillBtn as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(backfillBtn)

    expect(await screen.findByText(/1 bài đủ điều kiện/)).toBeTruthy()

    // Bấm nút submit trong modal
    const modalButtons = screen.getAllByRole('button', {
      name: /Rải bù comment/,
    })
    fireEvent.click(modalButtons[modalButtons.length - 1] as HTMLElement)

    await waitFor(() =>
      expect(backfillSpy).toHaveBeenCalledWith({
        targetIds: ['t-1'],
        mode: 'use_page_config',
        onlyIfEmpty: true,
      }),
    )
  })

  it('loại bỏ selectedIds không còn trong danh sách và reset khi đổi lọc trang', async () => {
    vi.spyOn(queueApi, 'fetchTargets').mockResolvedValue(sampleTargets)
    vi.spyOn(pagesHook, 'usePages').mockReturnValue({
      data: samplePages,
    } as ReturnType<typeof pagesHook.usePages>)
    vi.spyOn(groupsApi, 'useGroups').mockReturnValue({
      data: [],
    } as unknown as ReturnType<typeof groupsApi.useGroups>)

    const onSelectedIdsChange = vi.fn()
    const onFilterChange = vi.fn()
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={qc}>
        <QueueTable
          filter={{}}
          onFilterChange={onFilterChange}
          selectedIds={['t-1', 't-stale']}
          onSelectedIdsChange={onSelectedIdsChange}
          showBackfillAction={false}
        />
      </QueryClientProvider>,
    )

    await waitFor(() =>
      expect(onSelectedIdsChange).toHaveBeenCalledWith(['t-1']),
    )

    // Đổi bộ lọc trang -> reset selectedIds về []
    const pageSelect = screen.getByRole('combobox', { name: 'Lọc theo trang' })
    fireEvent.mouseDown(pageSelect.closest('.ant-select') ?? pageSelect)
    const dropdown = document.querySelector(
      '.ant-select-dropdown:not(.ant-select-dropdown-hidden)',
    )
    const option = dropdown?.querySelector('.ant-select-item-option')
    expect(option).toBeTruthy()
    if (option) fireEvent.click(option)

    expect(onFilterChange).toHaveBeenCalledWith({ pageId: 'pg-1' })
    expect(onSelectedIdsChange).toHaveBeenCalledWith([])
  })
})
