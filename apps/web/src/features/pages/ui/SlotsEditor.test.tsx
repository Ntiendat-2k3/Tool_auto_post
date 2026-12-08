import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SlotsEditor } from './SlotsEditor'

afterEach(cleanup)

describe('SlotsEditor', () => {
  it('thêm khung 08:00 thứ 2-6 rồi Lưu gọi onSave đúng dữ liệu', () => {
    const onSave = vi.fn()
    render(<SlotsEditor value={[]} onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: /Thêm khung giờ/ }))
    fireEvent.click(screen.getByRole('button', { name: /Lưu/ }))
    expect(onSave).toHaveBeenCalledWith([
      { timeOfDay: '08:00', weekdays: [1, 2, 3, 4, 5] },
    ])
  })

  it('bỏ chọn hết các thứ thì nút Lưu bị disable', () => {
    render(<SlotsEditor value={[]} onSave={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Thêm khung giờ/ }))
    for (const d of ['T2', 'T3', 'T4', 'T5', 'T6']) {
      fireEvent.click(screen.getByRole('button', { name: d }))
    }
    const save = screen.getByRole('button', { name: /Lưu/ })
    expect((save as HTMLButtonElement).disabled).toBe(true)
  })
})
