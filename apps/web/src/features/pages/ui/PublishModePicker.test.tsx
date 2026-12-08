import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PublishModePicker } from './PublishModePicker'

afterEach(cleanup)

describe('PublishModePicker', () => {
  it('đổi sang tool mà có bài xoá lỗi thì hiện hộp thoại liệt kê bài đó', async () => {
    const onChange = vi
      .fn()
      .mockResolvedValue({ failed: [{ id: 't1', error: 'Lỗi mạng' }] })
    render(
      <PublishModePicker
        pages={[{ id: 'p1', publishMode: 'facebook' }]}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('radio', { name: /Tool tự đăng/ }))
    expect(onChange).toHaveBeenCalledWith(['p1'], 'tool')
    expect(await screen.findByText(/t1/)).toBeTruthy()
  })

  it('chọn nhiều trang khác chế độ: bấm Tool áp cho các trang đang khác', () => {
    const onChange = vi.fn().mockResolvedValue({ failed: [] })
    render(
      <PublishModePicker
        pages={[
          { id: 'p1', publishMode: 'tool' },
          { id: 'p2', publishMode: 'facebook' },
          { id: 'p3', publishMode: 'facebook' },
        ]}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('radio', { name: /Tool tự đăng/ }))
    expect(onChange).toHaveBeenCalledWith(['p2', 'p3'], 'tool')
  })
})
