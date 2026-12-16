import type { PageDto, PlannedTarget } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ComposerForm } from './ComposerForm'

afterEach(cleanup)

// jsdom không có ResizeObserver mà antd (TextArea) cần.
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
    name: 'Trang A',
    pictureUrl: null,
    status: 'active',
    publishMode: 'tool',
    groupId: null,
    rule: null,
  },
]

const targets: PlannedTarget[] = [
  {
    pageId: 'p1',
    scheduledAt: '2026-12-09T01:00:00.000Z',
    renderedContent: 'Xin chào',
    renderedComment: null,
  },
]

function setup() {
  const onPreview = vi.fn().mockResolvedValue(targets)
  const onConfirm = vi.fn().mockResolvedValue(undefined)
  const onUpload = vi.fn()
  render(
    <ComposerForm
      pages={pages}
      onPreview={onPreview}
      onConfirm={onConfirm}
      onUpload={onUpload}
    />,
  )
  return { onPreview, onConfirm }
}

describe('ComposerForm', () => {
  it('chọn link mà trống URL thì Xem trước lịch bị disable và hiện lỗi', () => {
    setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Link' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang A' }))
    const btn = screen.getByRole('button', { name: /Xem trước lịch/ })
    expect((btn as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Bài link cần linkUrl')).toBeTruthy()
  })

  it('Xác nhận gửi targets đúng bằng dữ liệu xem trước', async () => {
    const { onPreview, onConfirm } = setup()
    fireEvent.change(screen.getByLabelText('Nội dung'), {
      target: { value: 'Xin chào' },
    })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang A' }))
    fireEvent.click(screen.getByRole('button', { name: /Xem trước lịch/ }))
    await waitFor(() => expect(onPreview).toHaveBeenCalled())
    fireEvent.click(await screen.findByRole('button', { name: /Xác nhận/ }))
    await waitFor(() => expect(onConfirm).toHaveBeenCalled())
    expect(onConfirm.mock.calls[0]?.[0]).toMatchObject({
      kind: 'text',
      content: 'Xin chào',
      pageIds: ['p1'],
      schedule: { mode: 'now' },
      targets,
    })
  })

  it('hiển thị ghi chú chế độ thư mục nhập + tên Link Pool và không cho gửi bài văn bản trống ở chế độ sequential/filename_link', () => {
    render(
      <ComposerForm
        pages={pages}
        poolSummaries={{
          p1: {
            caption: { poolName: 'Kho STT', itemCount: 4 },
            comment: null,
            link: null,
            contentMode: 'sequential',
            linkedLinkPoolName: 'Link Phim',
          },
        }}
        onPreview={vi.fn()}
        onConfirm={vi.fn()}
        onUpload={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang A' }))
    const btn = screen.getByRole('button', { name: /Xem trước lịch/ })
    expect((btn as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Khớp STT/i)).toBeTruthy()
    expect(screen.getByText(/thư mục nhập/i)).toBeTruthy()
    expect(screen.getByText(/Link Phim/)).toBeTruthy()
  })

  it('chế độ random có linkedLinkPoolName hiển thị cả kho caption lẫn tên Link Pool và cho phép Xem trước lịch khi trống nội dung', () => {
    render(
      <ComposerForm
        pages={pages}
        poolSummaries={{
          p1: {
            caption: { poolName: 'Kho Random', itemCount: 3 },
            comment: null,
            link: null,
            contentMode: 'random',
            linkedLinkPoolName: 'Link Phim',
          },
        }}
        onPreview={vi.fn()}
        onConfirm={vi.fn()}
        onUpload={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang A' }))
    const btn = screen.getByRole('button', { name: /Xem trước lịch/ })
    expect((btn as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText(/Kho Random/)).toBeTruthy()
    expect(screen.getByText(/Link Phim/)).toBeTruthy()
  })

  it('chế độ filename_link_inline hiển thị tên chế độ và tên Link Pool', () => {
    render(
      <ComposerForm
        pages={pages}
        poolSummaries={{
          p1: {
            caption: null,
            comment: null,
            link: null,
            contentMode: 'filename_link_inline',
            linkedLinkPoolName: 'Link Inline',
          },
        }}
        onPreview={vi.fn()}
        onConfirm={vi.fn()}
        onUpload={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang A' }))
    const btn = screen.getByRole('button', { name: /Xem trước lịch/ })
    expect((btn as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Tên tệp \+ Link chung 1 dòng/)).toBeTruthy()
    expect(screen.getByText(/Link Inline/)).toBeTruthy()
  })

  it('trộn trang random (không Link Pool) và trang filename_link (có Link Pool) không rò tên Link Pool sang dòng random', () => {
    const mixedPages: PageDto[] = [
      ...pages,
      {
        id: 'p2',
        name: 'Trang B',
        pictureUrl: null,
        status: 'active',
        publishMode: 'tool',
        groupId: null,
        rule: null,
      },
    ]
    render(
      <ComposerForm
        pages={mixedPages}
        poolSummaries={{
          p1: {
            caption: { poolName: 'Kho Random', itemCount: 3 },
            comment: null,
            link: null,
            contentMode: 'random',
            linkedLinkPoolName: null,
          },
          p2: {
            caption: null,
            comment: null,
            link: null,
            contentMode: 'filename_link',
            linkedLinkPoolName: 'Link Phim B',
          },
        }}
        onPreview={vi.fn()}
        onConfirm={vi.fn()}
        onUpload={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang A' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang B' }))

    const randomLine = screen.getByText(/Để trống sẽ bốc từ kho "Kho Random"/)
    expect(randomLine.textContent).not.toContain('Link Phim B')
    expect(randomLine.textContent).not.toContain('kèm Link Pool')

    const folderLine = screen.getByText(/Trang B: đang đặt chế độ/)
    expect(folderLine.textContent).toContain('Link Phim B')
  })

  it('cho phép nhập nhiều tầng comment kèm upload ảnh và gửi comments + renderedComments preview', async () => {
    const mediaUuid = '11111111-1111-4111-8111-111111111111'
    const previewTargets: PlannedTarget[] = [
      {
        pageId: 'p1',
        scheduledAt: '2026-12-09T01:00:00.000Z',
        renderedContent: 'Bài viết test',
        renderedComment: 'Tầng 1',
        renderedComments: [
          {
            text: 'Tầng 1',
            mediaId: mediaUuid,
            mediaUrl: `/api/media/${mediaUuid}/file`,
          },
          { text: 'Tầng 2', mediaId: null, mediaUrl: null },
        ],
      },
    ]
    const onPreview = vi.fn().mockResolvedValue(previewTargets)
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    const onUpload = vi.fn().mockResolvedValue({
      id: mediaUuid,
      kind: 'image',
      warnings: [],
    })

    render(
      <ComposerForm
        pages={pages}
        onPreview={onPreview}
        onConfirm={onConfirm}
        onUpload={onUpload}
      />,
    )

    fireEvent.change(screen.getByLabelText('Nội dung'), {
      target: { value: 'Bài viết test' },
    })
    fireEvent.change(screen.getByLabelText('Nội dung comment tầng 1'), {
      target: { value: 'Tầng 1' },
    })

    const fileInput = screen.getByTestId('comment-image-input-0')
    const file = new File(['img'], 'comment1.jpg', { type: 'image/jpeg' })
    fireEvent.change(fileInput, { target: { files: [file] } })

    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(file, 'image'))
    await screen.findByAltText('Ảnh comment tầng 1')

    fireEvent.click(
      screen.getByRole('button', { name: /\+ Thêm tầng comment/ }),
    )
    fireEvent.change(screen.getByLabelText('Nội dung comment tầng 2'), {
      target: { value: 'Tầng 2' },
    })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang A' }))
    fireEvent.click(screen.getByRole('button', { name: /Xem trước lịch/ }))

    await waitFor(() => expect(onPreview).toHaveBeenCalled())
    expect(onPreview.mock.calls[0]?.[0]).toMatchObject({
      firstComment: 'Tầng 1',
      comments: [
        { text: 'Tầng 1', mediaId: mediaUuid },
        { text: 'Tầng 2', mediaId: null },
      ],
    })

    expect(await screen.findByText(/2 comment/)).toBeTruthy()
    expect(screen.getByText(/1 ảnh/)).toBeTruthy()
  })

  it('PoolNote hiển thị chi tiết commentMode, commentCount, rải hết kho và Ảnh kèm', () => {
    const twoPages: PageDto[] = [
      ...pages,
      {
        id: 'p2',
        name: 'Trang B',
        pictureUrl: null,
        status: 'active',
        publishMode: 'tool',
        groupId: null,
        rule: null,
      },
      {
        id: 'p3',
        name: 'Trang C',
        pictureUrl: null,
        status: 'active',
        publishMode: 'tool',
        groupId: null,
        rule: null,
      },
    ]

    render(
      <ComposerForm
        pages={twoPages}
        poolSummaries={{
          p1: {
            caption: null,
            comment: { poolName: 'Kho Cmt 5', itemCount: 10 },
            link: null,
            commentMode: 'random',
            commentCount: 5,
            imageMode: null,
            imagePoolName: null,
            imageCount: null,
          },
          p2: {
            caption: null,
            comment: { poolName: 'Kho Cmt All', itemCount: 8 },
            link: null,
            commentMode: 'random',
            commentCount: null,
            imageMode: null,
            imagePoolName: null,
            imageCount: null,
          },
          p3: {
            caption: null,
            comment: null,
            link: null,
            commentMode: null,
            commentCount: null,
            imageMode: 'folder_named',
            imagePoolName: 'Kho Ảnh Tên File',
            imageCount: 2,
          },
        }}
        onPreview={vi.fn()}
        onConfirm={vi.fn()}
        onUpload={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang A' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang B' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Trang C' }))

    expect(screen.getByText(/5 comment\/bài/)).toBeTruthy()
    expect(screen.getByText(/rải hết kho/)).toBeTruthy()
    expect(
      screen.getByText(
        /Trang C: Ảnh: folder_named \(2 ảnh\) · Kho "Kho Ảnh Tên File"/,
      ),
    ).toBeTruthy()
    expect(
      screen.queryByText(/Để trống sẽ bốc từ kho.*Kho Ảnh Tên File/),
    ).toBeNull()
  })
})
