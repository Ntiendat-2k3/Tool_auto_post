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

  it('hỗ trợ gán kho comment ngẫu nhiên cho trang với commentCount mặc định 1', async () => {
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

    fireEvent.click(screen.getByRole('radio', { name: 'Kho Ngẫu nhiên' }))
    openSelect('Chọn kho')
    fireEvent.click(within(getLatestDropdown()).getByText(/Comment Hay/))
    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))

    await waitFor(() =>
      expect(onAssign).toHaveBeenCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: 'cmt-1',
        mode: 'random',
        commentCount: 1,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }),
    )
  })

  it('hỗ trợ chế độ Không bình luận, Từ tên tệp, commentCount và Rải hết toàn bộ kho cho comment', async () => {
    const onAssign = vi.fn().mockResolvedValue(undefined)
    const commentPools: PoolDto[] = [
      ...allPools,
      {
        id: 'cmt-rand',
        kind: 'comment',
        name: 'Comment Ngẫu Nhiên',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 10,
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

    fireEvent.click(screen.getByRole('radio', { name: 'Không bình luận' }))
    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))
    await waitFor(() =>
      expect(onAssign).toHaveBeenLastCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: null,
        mode: 'none',
        commentCount: null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }),
    )

    fireEvent.click(screen.getByRole('radio', { name: /Từ tên tệp/i }))
    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))
    await waitFor(() =>
      expect(onAssign).toHaveBeenLastCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: null,
        mode: 'filename',
        commentCount: null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }),
    )

    fireEvent.click(screen.getByRole('radio', { name: 'Kho Ngẫu nhiên' }))
    openSelect('Chọn kho')
    fireEvent.click(within(getLatestDropdown()).getByText(/Comment Ngẫu Nhiên/))

    const countInput = screen.getByRole('spinbutton', {
      name: /Số comment mỗi bài/i,
    }) as HTMLInputElement
    fireEvent.change(countInput, { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))

    await waitFor(() =>
      expect(onAssign).toHaveBeenLastCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: 'cmt-rand',
        mode: 'random',
        commentCount: 5,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }),
    )

    fireEvent.click(screen.getByRole('radio', { name: 'Kho Ngẫu nhiên' }))
    openSelect('Chọn kho')
    fireEvent.click(within(getLatestDropdown()).getByText(/Comment Ngẫu Nhiên/))
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Rải hết toàn bộ kho/i }),
    )
    const countInputAfter = screen.getByRole('spinbutton', {
      name: /Số comment mỗi bài/i,
    }) as HTMLInputElement
    expect(countInputAfter.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))

    await waitFor(() =>
      expect(onAssign).toHaveBeenLastCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: 'cmt-rand',
        mode: 'random',
        commentCount: null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }),
    )
  })

  it('phân biệt commentCount: null (Rải hết toàn bộ kho) với commentCount: undefined (legacy v1 mặc định 1)', async () => {
    const onAssign = vi.fn().mockResolvedValue(undefined)
    const commentPools: PoolDto[] = [
      ...allPools,
      {
        id: 'c1',
        kind: 'comment',
        name: 'Comment Rải Hết',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 5,
      },
    ]
    const assignments: PoolAssignmentDto[] = [
      {
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: 'c1',
        mode: 'random',
        commentCount: null,
      },
      {
        ownerType: 'page',
        ownerId: 'p2',
        kind: 'comment',
        poolId: 'c1',
      },
    ]

    render(
      <PoolAssign
        kind="comment"
        allPools={commentPools}
        assignments={assignments}
        pages={pages}
        groups={groups}
        saving={false}
        onAssign={onAssign}
      />,
    )

    // p1: explicit commentCount: null -> đánh dấu Rải hết toàn bộ kho
    openSelect('Chọn trang')
    fireEvent.click(within(getLatestDropdown()).getByText('Trang Một'))

    const spreadCheckbox = screen.getByRole('checkbox', {
      name: /Rải hết toàn bộ kho/i,
    }) as HTMLInputElement
    expect(spreadCheckbox.checked).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))
    await waitFor(() =>
      expect(onAssign).toHaveBeenLastCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: 'c1',
        mode: 'random',
        commentCount: null,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }),
    )

    // p2: legacy omitted commentCount (undefined) -> bỏ tick Rải hết toàn bộ kho, mặc định 1
    openSelect('Chọn trang')
    fireEvent.click(within(getLatestDropdown()).getByText('Trang Hai'))
    expect(
      (
        screen.getByRole('checkbox', {
          name: /Rải hết toàn bộ kho/i,
        }) as HTMLInputElement
      ).checked,
    ).toBe(false)
    const countInput = screen.getByRole('spinbutton', {
      name: /Số comment mỗi bài/i,
    }) as HTMLInputElement
    expect(countInput.disabled).toBe(false)
    expect(countInput.value).toBe('1')

    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))
    await waitFor(() =>
      expect(onAssign).toHaveBeenLastCalledWith({
        ownerType: 'page',
        ownerId: 'p2',
        kind: 'comment',
        poolId: 'c1',
        mode: 'random',
        commentCount: 1,
        imageMode: null,
        imagePoolId: null,
        imageCount: null,
      }),
    )
  })

  it('chọn imageMode stt tự khóa chữ sang sequential và cảnh báo nếu kho ảnh không khớp STT hoặc rỗng', async () => {
    const onAssign = vi.fn().mockResolvedValue(undefined)
    const poolsWithImages: PoolDto[] = [
      ...allPools,
      {
        id: 'cmt-seq',
        kind: 'comment',
        name: 'Comment Khớp STT',
        strategy: 'sequential',
        linkedLinkPoolId: null,
        itemCount: 5,
      },
      {
        id: 'img-rand',
        kind: 'comment_image',
        name: 'Ảnh Ngẫu Nhiên',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 3,
      },
      {
        id: 'img-seq',
        kind: 'comment_image',
        name: 'Ảnh Khớp STT',
        strategy: 'sequential',
        linkedLinkPoolId: null,
        itemCount: 5,
      },
    ]

    render(
      <PoolAssign
        kind="comment"
        allPools={poolsWithImages}
        assignments={[]}
        pages={pages}
        groups={groups}
        saving={false}
        onAssign={onAssign}
      />,
    )

    openSelect('Chọn trang')
    fireEvent.click(within(getLatestDropdown()).getByText('Trang Một'))

    const imgFieldset = screen.getByRole('group', { name: 'Ảnh kèm comment' })
    fireEvent.click(
      within(imgFieldset).getByRole('radio', { name: 'Khớp STT' }),
    )

    const textFieldset = screen.getByRole('group', {
      name: 'Chế độ bình luận chữ',
    })
    const seqRadio = within(textFieldset).getByRole('radio', {
      name: 'Kho Khớp STT',
    }) as HTMLInputElement
    const randRadio = within(textFieldset).getByRole('radio', {
      name: 'Kho Ngẫu nhiên',
    }) as HTMLInputElement
    expect(seqRadio.checked).toBe(true)
    expect(seqRadio.disabled).toBe(true)
    expect(randRadio.disabled).toBe(true)

    openSelect('Chọn kho ảnh comment')
    fireEvent.click(within(getLatestDropdown()).getByText(/Ảnh Ngẫu Nhiên/))
    expect(screen.getByText(/chiến lược/i)).toBeTruthy()

    openSelect('Chọn kho ảnh comment')
    fireEvent.click(within(getLatestDropdown()).getByText(/Ảnh Khớp STT/))

    openSelect('Chọn kho')
    fireEvent.click(within(getLatestDropdown()).getByText(/Comment Khớp STT/))

    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))
    await waitFor(() =>
      expect(onAssign).toHaveBeenCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: 'cmt-seq',
        mode: 'sequential',
        commentCount: null,
        imageMode: 'stt',
        imagePoolId: 'img-seq',
        imageCount: null,
      }),
    )
  })

  it('chọn folder_named và folder_silent khóa chữ, xóa poolId/mode chữ và gửi imagePoolId + imageCount', async () => {
    const onAssign = vi.fn().mockResolvedValue(undefined)
    const poolsWithImages: PoolDto[] = [
      ...allPools,
      {
        id: 'cmt-rand',
        kind: 'comment',
        name: 'Comment Ngẫu Nhiên',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 4,
      },
      {
        id: 'img-rand',
        kind: 'comment_image',
        name: 'Ảnh Thư Mục',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 8,
      },
    ]

    render(
      <PoolAssign
        kind="comment"
        allPools={poolsWithImages}
        assignments={[]}
        pages={pages}
        groups={groups}
        saving={false}
        onAssign={onAssign}
      />,
    )

    openSelect('Chọn trang')
    fireEvent.click(within(getLatestDropdown()).getByText('Trang Một'))

    const imgFieldset = screen.getByRole('group', { name: 'Ảnh kèm comment' })
    fireEvent.click(
      within(imgFieldset).getByRole('radio', {
        name: 'Comment = tên file ảnh',
      }),
    )

    const textFieldset = screen.getByRole('group', {
      name: 'Chế độ bình luận chữ',
    })
    for (const radio of within(textFieldset).getAllByRole('radio')) {
      expect((radio as HTMLInputElement).disabled).toBe(true)
    }

    openSelect('Chọn kho ảnh comment')
    fireEvent.click(within(getLatestDropdown()).getByText(/Ảnh Thư Mục/))

    const imgCountInput = screen.getByRole('spinbutton', {
      name: /Số ảnh mỗi bài/i,
    }) as HTMLInputElement
    fireEvent.change(imgCountInput, { target: { value: '3' } })

    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))
    await waitFor(() =>
      expect(onAssign).toHaveBeenLastCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: null,
        mode: null,
        commentCount: null,
        imageMode: 'folder_named',
        imagePoolId: 'img-rand',
        imageCount: 3,
      }),
    )

    fireEvent.click(
      within(imgFieldset).getByRole('radio', { name: 'Chỉ comment ảnh' }),
    )
    openSelect('Chọn kho ảnh comment')
    fireEvent.click(within(getLatestDropdown()).getByText(/Ảnh Thư Mục/))
    fireEvent.click(screen.getByRole('button', { name: /Lưu gán kho/i }))
    await waitFor(() =>
      expect(onAssign).toHaveBeenLastCalledWith({
        ownerType: 'page',
        ownerId: 'p1',
        kind: 'comment',
        poolId: null,
        mode: null,
        commentCount: null,
        imageMode: 'folder_silent',
        imagePoolId: 'img-rand',
        imageCount: 1,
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

  it('BulkContentConfigModal hỗ trợ cấu hình comment nhiều tầng + ảnh kèm hàng loạt', async () => {
    const onAssignBulk = vi.fn().mockResolvedValue(undefined)
    const poolsWithImages: PoolDto[] = [
      ...allPools,
      {
        id: 'img-rand',
        kind: 'comment_image',
        name: 'Ảnh Thư Mục',
        strategy: 'random',
        linkedLinkPoolId: null,
        itemCount: 5,
      },
    ]

    render(
      <BulkContentConfigModal
        open={true}
        onClose={vi.fn()}
        kind="comment"
        allPools={poolsWithImages}
        pages={pages}
        groups={groups}
        saving={false}
        onAssignBulk={onAssignBulk}
      />,
    )

    fireEvent.click(screen.getByRole('checkbox', { name: /Trang Một/ }))
    const imgFieldset = screen.getByRole('group', { name: 'Ảnh kèm comment' })
    fireEvent.click(
      within(imgFieldset).getByRole('radio', { name: 'Chỉ comment ảnh' }),
    )
    openSelect('Chọn kho ảnh comment')
    fireEvent.click(within(getLatestDropdown()).getByText(/Ảnh Thư Mục/))
    const imgCountInput = screen.getByRole('spinbutton', {
      name: /Số ảnh mỗi bài/i,
    }) as HTMLInputElement
    fireEvent.change(imgCountInput, { target: { value: '2' } })

    fireEvent.click(screen.getByRole('button', { name: /Áp dụng/i }))

    await waitFor(() =>
      expect(onAssignBulk).toHaveBeenCalledWith({
        ownerType: 'page',
        ownerIds: ['p1'],
        kind: 'comment',
        poolId: null,
        mode: null,
        commentCount: null,
        imageMode: 'folder_silent',
        imagePoolId: 'img-rand',
        imageCount: 2,
      }),
    )
  })
})
