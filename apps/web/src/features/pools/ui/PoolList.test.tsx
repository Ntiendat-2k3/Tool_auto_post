import type { PoolDto } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoolList } from './PoolList'

afterEach(cleanup)

// jsdom không có ResizeObserver mà antd (Popconfirm) cần.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

const pools: PoolDto[] = [
  {
    id: 'p1',
    kind: 'caption',
    name: 'Kho phim',
    strategy: 'random',
    linkedLinkPoolId: 'l1',
    itemCount: 4,
  },
  {
    id: 'p2',
    kind: 'caption',
    name: 'Kho STT',
    strategy: 'sequential',
    linkedLinkPoolId: null,
    itemCount: 2,
  },
]

const allPools: PoolDto[] = [
  ...pools,
  {
    id: 'l1',
    kind: 'link',
    name: 'Link phim',
    strategy: 'random',
    linkedLinkPoolId: null,
    itemCount: 5,
  },
]

describe('PoolList', () => {
  it('hiển thị badge chiến lược, badge Link Pool và tạo kho với chiến lược đã chọn', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined)
    render(
      <PoolList
        pools={pools}
        allPools={allPools}
        kind="caption"
        kindLabel="Caption"
        selectedId="p1"
        onSelect={vi.fn()}
        onCreate={onCreate}
        onRename={vi.fn()}
        onChangeStrategy={vi.fn()}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.getAllByText('Ngẫu nhiên').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Khớp STT').length).toBeGreaterThan(0)
    expect(screen.getByText('Link: Link phim')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: 'Khớp STT' }))
    fireEvent.change(screen.getByLabelText('Tên kho mới'), {
      target: { value: 'Kho mới STT' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kho' }))

    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledWith('Kho mới STT', 'sequential'),
    )
  })

  it('bấm đổi chiến lược mở Popconfirm và xác nhận gọi onChangeStrategy', async () => {
    const onChangeStrategy = vi.fn().mockResolvedValue(undefined)
    render(
      <PoolList
        pools={[pools[0] as PoolDto]}
        allPools={allPools}
        kind="caption"
        kindLabel="Caption"
        selectedId="p1"
        onSelect={vi.fn()}
        onCreate={vi.fn()}
        onRename={vi.fn()}
        onChangeStrategy={onChangeStrategy}
        onDelete={vi.fn()}
      />,
    )

    fireEvent.click(
      screen.getByRole('button', { name: /Chuyển sang Khớp STT/i }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Chuyển' }))
    await waitFor(() =>
      expect(onChangeStrategy).toHaveBeenCalledWith('p1', 'sequential'),
    )
  })

  it('không phát sinh unhandled rejection khi onChangeStrategy reject', async () => {
    const onChangeStrategy = vi
      .fn()
      .mockRejectedValue(new Error('Switch failed'))
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)

    try {
      render(
        <PoolList
          pools={[pools[0] as PoolDto]}
          allPools={allPools}
          kind="caption"
          kindLabel="Caption"
          selectedId="p1"
          onSelect={vi.fn()}
          onCreate={vi.fn()}
          onRename={vi.fn()}
          onChangeStrategy={onChangeStrategy}
          onDelete={vi.fn()}
        />,
      )

      fireEvent.click(
        screen.getByRole('button', { name: /Chuyển sang Khớp STT/i }),
      )
      fireEvent.click(await screen.findByRole('button', { name: 'Chuyển' }))
      await waitFor(() =>
        expect(onChangeStrategy).toHaveBeenCalledWith('p1', 'sequential'),
      )

      await new Promise((r) => setTimeout(r, 20))
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('kho comment_image hỗ trợ Ngẫu nhiên/Khớp STT, tạo kho mới và không hiện badge Link Pool', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined)
    const imgPools: PoolDto[] = [
      {
        id: 'img1',
        kind: 'comment_image',
        name: 'Ảnh Ngẫu Nhiên',
        strategy: 'random',
        linkedLinkPoolId: 'l1',
        itemCount: 3,
      },
      {
        id: 'img2',
        kind: 'comment_image',
        name: 'Ảnh STT',
        strategy: 'sequential',
        linkedLinkPoolId: null,
        itemCount: 2,
      },
    ]
    const mixedAll: PoolDto[] = [...allPools, ...imgPools]

    const { rerender } = render(
      <PoolList
        pools={imgPools}
        allPools={mixedAll}
        kind="comment_image"
        kindLabel="Ảnh Comment"
        selectedId="img1"
        onSelect={vi.fn()}
        onCreate={onCreate}
        onRename={vi.fn()}
        onChangeStrategy={vi.fn()}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.getAllByText('Ngẫu nhiên').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Khớp STT').length).toBeGreaterThan(0)
    expect(screen.queryByText(/Link:/)).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'Khớp STT' }))
    fireEvent.change(screen.getByLabelText('Tên kho mới'), {
      target: { value: 'Kho ảnh mới' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo kho' }))

    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledWith('Kho ảnh mới', 'sequential'),
    )

    // Tab link không được đếm comment_image vào số kho gắn link.
    rerender(
      <PoolList
        pools={[allPools[2] as PoolDto]}
        allPools={mixedAll}
        kind="link"
        kindLabel="Link"
        selectedId="l1"
        onSelect={vi.fn()}
        onCreate={onCreate}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByText('Gắn 1 kho')).toBeTruthy()
  })
})
it('Tiểu sử chỉ hỗ trợ ngẫu nhiên', () => {
  render(
    <PoolList
      pools={[]}
      kind="bio"
      kindLabel="Tiểu sử"
      selectedId={null}
      onSelect={vi.fn()}
      onCreate={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
    />,
  )
  expect(screen.queryByText('Khớp STT')).toBeNull()
})
