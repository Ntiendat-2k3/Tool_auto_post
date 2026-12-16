import type { TargetDto } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as queueApi from '../queue.api'
import { EditTargetModal } from './EditTargetModal'

afterEach(cleanup)

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

const mediaUuid1 = '33333333-3333-4333-8333-333333333331'
const mediaUuid2 = '33333333-3333-4333-8333-333333333332'

const baseTarget: TargetDto = {
  id: 'target-1',
  postId: 'post-1',
  pageId: 'page-1',
  pageName: 'Trang A',
  kind: 'text',
  scheduledAt: '2026-12-09T01:00:00.000Z',
  originalScheduledAt: '2026-12-09T01:00:00.000Z',
  status: 'queued',
  attempts: 0,
  renderedContent: 'Caption ban đầu',
  renderedComment: 'Comment chờ 1',
  comments: [
    {
      id: 'c-posted',
      targetId: 'target-1',
      orderIndex: 0,
      text: 'Đã đăng trước',
      mediaId: mediaUuid1,
      mediaUrl: `/api/media/${mediaUuid1}/file`,
      status: 'posted',
      fbCommentId: 'fb_cmt_999',
      postedAt: '2026-12-09T01:02:00.000Z',
      errorCode: null,
      errorMessage: null,
    },
    {
      id: 'c-failed',
      targetId: 'target-1',
      orderIndex: 1,
      text: 'Comment bị lỗi',
      mediaId: null,
      mediaUrl: null,
      status: 'failed',
      fbCommentId: null,
      postedAt: null,
      errorCode: 'rate_limit',
      errorMessage: 'Quá giới hạn gửi bình luận',
    },
    {
      id: 'c-pending',
      targetId: 'target-1',
      orderIndex: 2,
      text: 'Comment chờ 2',
      mediaId: null,
      mediaUrl: null,
      status: 'pending',
      fbCommentId: null,
      postedAt: null,
      errorCode: null,
      errorMessage: null,
    },
  ],
  fbPostId: null,
  permalink: null,
  errorCode: null,
  errorMessage: null,
  commentWarning: null,
  publishedAt: null,
  note: null,
}

describe('EditTargetModal', () => {
  it('hiển thị lịch sử comment với trạng thái, fbCommentId, errorMessage, thumbnail và gửi comments khi Lưu', () => {
    const onSave = vi.fn()
    render(
      <EditTargetModal target={baseTarget} onClose={vi.fn()} onSave={onSave} />,
    )

    expect(screen.getByText('Đã đăng')).toBeTruthy()
    expect(screen.getByText(/fb_cmt_999/)).toBeTruthy()
    expect(screen.getByText('Quá giới hạn gửi bình luận')).toBeTruthy()
    expect(screen.getByAltText('Ảnh comment #1')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Nội dung comment tầng 1'), {
      target: { value: 'Comment đã sửa' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Lưu/ }))

    expect(onSave).toHaveBeenCalledWith({
      renderedContent: 'Caption ban đầu',
      renderedComment: 'Comment đã sửa',
      comments: [
        { text: 'Comment đã sửa', mediaId: null },
        { text: 'Comment chờ 2', mediaId: null },
      ],
    })
  })

  it('bấm Chọn lại biến thể cập nhật cả danh sách comments từ renderedComments', async () => {
    const spy = vi.spyOn(queueApi, 'fetchVariant').mockResolvedValue({
      renderedContent: 'Caption mới',
      renderedComment: 'Biến thể 1',
      renderedComments: [
        {
          text: 'Biến thể 1',
          mediaId: mediaUuid2,
          mediaUrl: `/api/media/${mediaUuid2}/file`,
        },
        { text: 'Biến thể 2', mediaId: null, mediaUrl: null },
      ],
    })

    const onSave = vi.fn()
    render(
      <EditTargetModal target={baseTarget} onClose={vi.fn()} onSave={onSave} />,
    )

    fireEvent.click(screen.getByRole('button', { name: /Chọn lại biến thể/ }))
    await waitFor(() => expect(spy).toHaveBeenCalledWith('target-1'))

    expect(
      (screen.getByLabelText('Nội dung comment tầng 1') as HTMLTextAreaElement)
        .value,
    ).toBe('Biến thể 1')
    expect(
      (screen.getByLabelText('Nội dung comment tầng 2') as HTMLTextAreaElement)
        .value,
    ).toBe('Biến thể 2')

    fireEvent.click(screen.getByRole('button', { name: /Lưu/ }))
    expect(onSave).toHaveBeenCalledWith({
      renderedContent: 'Caption mới',
      renderedComment: 'Biến thể 1',
      comments: [
        { text: 'Biến thể 1', mediaId: mediaUuid2 },
        { text: 'Biến thể 2', mediaId: null },
      ],
    })

    spy.mockRestore()
  })
})
