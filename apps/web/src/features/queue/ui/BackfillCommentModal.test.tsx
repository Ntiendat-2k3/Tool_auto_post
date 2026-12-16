import type { TargetDto } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BackfillCommentModal } from './BackfillCommentModal'

afterEach(cleanup)

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

const publishedTarget: TargetDto = {
  id: 't-pub-1',
  postId: 'post-1',
  pageId: 'page-1',
  pageName: 'Trang Đã Đăng',
  kind: 'text',
  scheduledAt: '2026-12-09T01:00:00.000Z',
  originalScheduledAt: '2026-12-09T01:00:00.000Z',
  status: 'published',
  attempts: 1,
  renderedContent: 'Nội dung bài đã đăng',
  renderedComment: null,
  comments: [],
  fbPostId: '12345_67890',
  permalink: 'https://fb.com/12345_67890',
  errorCode: null,
  errorMessage: null,
  commentWarning: null,
  publishedAt: '2026-12-09T01:01:00.000Z',
  note: null,
}

const queuedTarget: TargetDto = {
  ...publishedTarget,
  id: 't-queued-2',
  pageId: 'page-2',
  pageName: 'Trang Chờ Đăng',
  status: 'queued',
  fbPostId: null,
  permalink: null,
  publishedAt: null,
}

describe('BackfillCommentModal', () => {
  it('hiển thị tóm tắt bài đủ điều kiện và gửi payload use_page_config kèm kết quả queued/skipped', async () => {
    const onSubmit = vi.fn().mockResolvedValue({
      queued: 1,
      skipped: 1,
      skippedReasons: { 't-pub-2': 'already_has_comments' },
      targetIds: ['t-pub-1'],
    })

    render(
      <BackfillCommentModal
        open
        targets={[publishedTarget, queuedTarget]}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    )

    expect(screen.getByText(/Đã chọn 2 bài/)).toBeTruthy()
    expect(screen.getByText(/1 bài đủ điều kiện/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Rải bù comment/ }))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        targetIds: ['t-pub-1'],
        mode: 'use_page_config',
        onlyIfEmpty: true,
      }),
    )

    expect(await screen.findByText(/Đã xếp hàng 1 bài/)).toBeTruthy()
    expect(screen.getByText(/Bỏ qua 1 bài/)).toBeTruthy()
  })

  it('chế độ manual kiểm tra rỗng, hỗ trợ thêm nhiều tầng + upload ảnh và bỏ chọn onlyIfEmpty', async () => {
    const mediaUuid = '22222222-2222-4222-8222-222222222222'
    const onSubmit = vi.fn().mockResolvedValue({
      queued: 1,
      skipped: 0,
      skippedReasons: {},
      targetIds: ['t-pub-1'],
    })
    const onUpload = vi.fn().mockResolvedValue({
      id: mediaUuid,
      kind: 'image',
      warnings: [],
    })

    render(
      <BackfillCommentModal
        open
        targets={[publishedTarget]}
        onClose={vi.fn()}
        onSubmit={onSubmit}
        onUpload={onUpload}
      />,
    )

    fireEvent.click(screen.getByRole('radio', { name: /Nhập thủ công/ }))

    // Để trống cả chữ và ảnh thì báo lỗi validate và không gọi onSubmit
    fireEvent.click(screen.getByRole('button', { name: /Rải bù comment/ }))
    expect(
      await screen.findByText(/Cần ít nhất 1 comment có chữ hoặc ảnh đính kèm/),
    ).toBeTruthy()
    expect(onSubmit).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Nội dung comment tầng 1'), {
      target: { value: 'Comment bù 1' },
    })
    const file = new File(['img'], 'proof.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('comment-image-input-0'), {
      target: { files: [file] },
    })
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(file))
    await screen.findByAltText('Ảnh comment tầng 1')

    fireEvent.click(
      screen.getByRole('button', { name: /\+ Thêm tầng comment/ }),
    )
    fireEvent.change(screen.getByLabelText('Nội dung comment tầng 2'), {
      target: { value: 'Comment bù 2' },
    })

    fireEvent.click(
      screen.getByRole('checkbox', { name: /Chỉ rải cho bài chưa có comment/ }),
    )
    fireEvent.click(screen.getByRole('button', { name: /Rải bù comment/ }))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        targetIds: ['t-pub-1'],
        mode: 'manual',
        onlyIfEmpty: false,
        comments: [
          { text: 'Comment bù 1', mediaId: mediaUuid },
          { text: 'Comment bù 2', mediaId: null },
        ],
      }),
    )
  })
})
