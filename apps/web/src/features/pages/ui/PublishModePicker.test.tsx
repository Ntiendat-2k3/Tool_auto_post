import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PublishModePicker } from './PublishModePicker'

afterEach(cleanup)

describe('PublishModePicker', () => {
  it('đổi sang tool mà có bài xoá lỗi thì hiện hộp thoại liệt kê bài đó', async () => {
    const onChange = vi
      .fn()
      .mockResolvedValue({ failed: [{ id: 't1', error: 'Lỗi mạng' }] })
    render(<PublishModePicker value="facebook" onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: /Tool tự đăng/ }))
    expect(onChange).toHaveBeenCalledWith('tool')
    expect(await screen.findByText(/t1/)).toBeTruthy()
  })
})
