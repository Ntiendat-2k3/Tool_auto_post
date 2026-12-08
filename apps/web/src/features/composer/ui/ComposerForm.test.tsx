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
})
