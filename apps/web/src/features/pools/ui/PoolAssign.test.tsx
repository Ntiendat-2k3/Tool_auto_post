import type { GroupDto, PageDto, PoolAssignmentDto, PoolDto } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BulkContentConfigModal } from './BulkContentConfigModal'
import { PoolAssign } from './PoolAssign'

afterEach(cleanup)

// jsdom không có ResizeObserver mà antd (Select/Modal) cần.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

const pages: PageDto[] = [
  {
    id: 'p1',
    name: 'Trang Một',
    pictureUrl: null,
    status: 'active',
    publishMode: 'tool',
    groupId: 'g1',
    rule: null,
  },
  {
    id: 'p2',
    name: 'Trang Hai',
    pictureUrl: null,
    status: 'active',
    publishMode: 'tool',
    groupId: null,
    rule: null,
  },
]

const groups: GroupDto[] = [
  {
    id: 'g1',
    name: 'Nhóm Phim',
    pageIds: ['p1'],
  },
]

const allPools: PoolDto[] = [
  {
    id: 'cap-rand',
    kind: 'caption',
    name: 'Caption Ngẫu Nhiên',
    strategy: 'random',
    linkedLinkPoolId: 'lp1',
    itemCount: 5,
  },
  {
    id: 'cap-seq',
    kind: 'caption',
    name: 'Caption Khớp STT',
    strategy: 'sequential',
    linkedLinkPoolId: null,
    itemCount: 3,
  },
  {
    id: 'cap-empty',
    kind: 'caption',
    name: 'Caption Trống',
    strategy: 'sequential',
    linkedLinkPoolId: null,
    itemCount: 0,
  },
  {
    id: 'lp1',
    kind: 'link',
    name: 'Kho Link Phim',
    strategy: 'random',
    linkedLinkPoolId: null,
    itemCount: 4,
  },
]

function openSelect(label: string) {
  const combo = screen.getByRole('combobox', { name: label })
  const selector = combo.closest('.ant-select') ?? combo
  fireEvent.mouseDown(selector)
}

function getLatestDropdown(): HTMLElement {
  const dropdowns = Array.from(
    document.querySelectorAll(
      '.ant-select-dropdown:not(.ant-select-dropdown-hidden)',
    ),
  )
  const last = dropdowns[dropdowns.length - 1]
  if (!last) throw new Error('Không tìm thấy dropdown Select đang mở')
  return last as HTMLElement
}

describe('PoolAssign', () => {
  it('chọn Dùng chung với nhóm gửi mode: null, poolId: null, linkPoolId: null', async () => {
    const onAssign = vi.fn().mockResolvedValue(undefined)
    const assignments: PoolAssignmentDto[] = [
      {
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'caption',
        poolId: null,
        mode: 'filename',
        linkPoolId: null,
      },
    ]

    render(
      <PoolAssign
        kind="caption"
        allPools={allPools}
        assignments={assignments}
        pages={pages}
        groups={groups}
        saving={false}
        onAssign={onAssign}
      />,
    )

    openSelect('Chọn trang')
    fireEvent.click(within(getLatestDropdown()).getByText('Trang Một'))

    fireEvent.click(screen.getByRole('radio', { name: /Dùng chung với nhóm/i }))
    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))

    await waitFor(() =>
      expect(onAssign).toHaveBeenCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'caption',
        poolId: null,
        mode: null,
        linkPoolId: null,
      }),
    )
  })

  it('chọn Tên tệp + Link và tick Link chung 1 dòng gửi mode: filename_link_inline', async () => {
    const onAssign = vi.fn().mockResolvedValue(undefined)

    render(
      <PoolAssign
        kind="caption"
        allPools={allPools}
        assignments={[]}
        pages={pages}
        groups={groups}
        saving={false}
        onAssign={onAssign}
      />,
    )

    openSelect('Chọn trang')
    fireEvent.click(within(getLatestDropdown()).getByText('Trang Một'))

    fireEvent.click(screen.getByRole('radio', { name: 'Tên tệp + Link' }))
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Link chung 1 dòng/i }),
    )

    openSelect('Chọn kho link')
    fireEvent.click(within(getLatestDropdown()).getByText(/Kho Link Phim/))

    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))

    await waitFor(() =>
      expect(onAssign).toHaveBeenCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'caption',
        poolId: null,
        mode: 'filename_link_inline',
        linkPoolId: 'lp1',
      }),
    )
  })

  it('khi chọn Kho Khớp STT chỉ liệt kê các kho có strategy === sequential và cảnh báo nếu kho đang gán lệch chiến lược hoặc trống', async () => {
    const onAssign = vi.fn().mockResolvedValue(undefined)
    const assignments: PoolAssignmentDto[] = [
      {
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'caption',
        poolId: 'cap-rand',
        mode: 'sequential',
        linkPoolId: null,
      },
    ]

    render(
      <PoolAssign
        kind="caption"
        allPools={allPools}
        assignments={assignments}
        pages={pages}
        groups={groups}
        saving={false}
        onAssign={onAssign}
      />,
    )

    openSelect('Chọn trang')
    fireEvent.click(within(getLatestDropdown()).getByText('Trang Một'))

    expect(screen.getByText(/lệch/i)).toBeTruthy()

    openSelect('Chọn kho')
    const dd = getLatestDropdown()
    expect(within(dd).getByText(/Caption Khớp STT/)).toBeTruthy()
    expect(within(dd).getByText(/Caption Trống/)).toBeTruthy()
    expect(within(dd).queryByText(/Caption Ngẫu Nhiên/)).toBeNull()

    fireEvent.click(within(dd).getByText(/Caption Trống/))
    expect(screen.getByText(/đang trống/i)).toBeTruthy()

    openSelect('Chọn kho')
    fireEvent.click(within(getLatestDropdown()).getByText(/Caption Khớp STT/))
    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))

    await waitFor(() =>
      expect(onAssign).toHaveBeenCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'caption',
        poolId: 'cap-seq',
        mode: 'sequential',
        linkPoolId: null,
      }),
    )
  })

  it('hỗ trợ gán kho comment cho trang bình thường', async () => {
    const onAssign = vi.fn().mockResolvedValue(undefined)
    const commentPools: PoolDto[] = [
      ...allPools,
      {
        id: 'cmt-1',
        kind: 'comment',
        name: 'Comment Hay',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 2,
      },
    ]

    render(
      <PoolAssign
        kind="comment"
        allPools={commentPools}
        assignments={[]}
        pages={pages}
        groups={groups}
        saving={false}
        onAssign={onAssign}
      />,
    )

    openSelect('Chọn trang')
    fireEvent.click(within(getLatestDropdown()).getByText('Trang Một'))

    openSelect('Chọn kho')
    fireEvent.click(within(getLatestDropdown()).getByText(/Comment Hay/))
    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))

    await waitFor(() =>
      expect(onAssign).toHaveBeenCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: 'cmt-1',
      }),
    )
  })
})

describe('BulkContentConfigModal', () => {
  it('dán danh sách ID báo số khớp/không tìm thấy và gọi onAssignBulk với đúng danh sách', async () => {
    const onAssignBulk = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()

    render(
      <BulkContentConfigModal
        open={true}
        onClose={onClose}
        kind="caption"
        allPools={allPools}
        pages={pages}
        groups={groups}
        saving={false}
        onAssignBulk={onAssignBulk}
      />,
    )

    fireEvent.change(screen.getByLabelText(/Dán danh sách ID/i), {
      target: { value: 'p1, unknown-id\np2' },
    })

    expect(screen.getByText(/Khớp 2/)).toBeTruthy()
    expect(screen.getByText(/Không tìm thấy 1/)).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: 'Tên tệp' }))
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng/i }))

    await waitFor(() =>
      expect(onAssignBulk).toHaveBeenCalledWith({
        ownerType: 'page',
        ownerIds: ['p1', 'p2'],
        kind: 'caption',
        poolId: null,
        mode: 'filename',
        linkPoolId: null,
      }),
    )
  })

  it('lọc theo tìm kiếm, chuyển sang Nhóm và gán hàng loạt kho Ngẫu nhiên', async () => {
    const onAssignBulk = vi.fn().mockResolvedValue(undefined)

    render(
      <BulkContentConfigModal
        open={true}
        onClose={vi.fn()}
        kind="caption"
        allPools={allPools}
        pages={pages}
        groups={groups}
        saving={false}
        onAssignBulk={onAssignBulk}
      />,
    )

    fireEvent.click(screen.getByRole('radio', { name: /Nhóm \(1\)/ }))
    fireEvent.change(screen.getByLabelText(/Tìm theo tên hoặc ID/i), {
      target: { value: 'Phim' },
    })
    fireEvent.click(screen.getByRole('checkbox', { name: /Nhóm Phim/ }))

    fireEvent.click(screen.getByRole('radio', { name: 'Kho Ngẫu nhiên' }))
    openSelect('Chọn kho')
    fireEvent.click(within(getLatestDropdown()).getByText(/Caption Ngẫu Nhiên/))

    fireEvent.click(screen.getByRole('button', { name: /Áp dụng/i }))

    await waitFor(() =>
      expect(onAssignBulk).toHaveBeenCalledWith({
        ownerType: 'group',
        ownerIds: ['g1'],
        kind: 'caption',
        poolId: 'cap-rand',
        mode: 'random',
        linkPoolId: null,
      }),
    )
  })
})
