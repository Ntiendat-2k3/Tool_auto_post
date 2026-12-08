import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ThemeSwitch } from '../molecules/ThemeSwitch'
import { menuItems } from './AppShell'

describe('menuItems', () => {
  it('có đúng 8 mục theo thứ tự', () => {
    expect(menuItems.map((m) => `${m.number} ${m.text}`)).toEqual([
      '01 Tổng quan',
      '02 Soạn bài',
      '03 Hàng đợi',
      '04 Fanpage',
      '05 Kho nội dung',
      '06 Thư mục nhập',
      '07 Cảnh báo',
      '08 Cài đặt',
    ])
  })
})

describe('ThemeSwitch', () => {
  it('bấm Sáng gọi setMode("light")', () => {
    const setMode = vi.fn()
    render(<ThemeSwitch mode="dark" setMode={setMode} />)
    fireEvent.click(screen.getByRole('button', { name: 'Sáng' }))
    expect(setMode).toHaveBeenCalledWith('light')
  })
})
