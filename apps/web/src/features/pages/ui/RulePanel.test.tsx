import { NATURAL_DEFAULTS } from '@tap/shared'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RulePanel } from './RulePanel'

afterEach(cleanup)

describe('RulePanel', () => {
  it('khoảng nghỉ 6 giờ, quy tắc mới mặc định không đăng ban đêm, Lưu gọi onSave đúng quy tắc', () => {
    const onSave = vi.fn()
    render(<RulePanel value={null} onSave={onSave} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Khoảng nghỉ' }))
    fireEvent.click(screen.getByRole('radio', { name: '6 giờ' }))
    fireEvent.click(screen.getByRole('button', { name: /Lưu/ }))
    expect(onSave).toHaveBeenCalledWith({
      type: 'interval',
      intervalMinutes: 360,
      firstPostImmediately: false,
      quietHours: true,
    })
  })

  it('khung giờ cố định mà chưa có khung nào thì nút Lưu bị disable', () => {
    render(<RulePanel value={null} onSave={vi.fn()} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Khung giờ cố định' }))
    const save = screen.getByRole('button', { name: /Lưu/ })
    expect((save as HTMLButtonElement).disabled).toBe(true)
  })

  it('chọn Tự nhiên rồi lưu ⇒ gửi quy tắc mặc định', () => {
    const onSave = vi.fn()
    render(<RulePanel value={null} onSave={onSave} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Tự nhiên' }))
    fireEvent.click(screen.getByRole('button', { name: /Lưu/ }))
    expect(onSave).toHaveBeenCalledWith(NATURAL_DEFAULTS)
  })
})
