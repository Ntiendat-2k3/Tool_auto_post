import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError } from '../../../shared/lib/http'
import { GeminiSettings } from './GeminiSettings'

afterEach(cleanup)
it('báo lỗi quyền tạo nội dung và chỉ lưu model thay thế khi người dùng bấm lưu', async () => {
  const onSave = vi.fn()
  const onTest = vi
    .fn()
    .mockRejectedValue(
      new ApiError(
        502,
        'gemini_model_unavailable',
        'Không dùng được mô hình (HTTP 404).',
      ),
    )
  render(
    <GeminiSettings
      settings={{ hasGeminiApiKey: true, geminiModel: 'gemini-2.5-flash' }}
      onSave={onSave}
      onTest={onTest}
    />,
  )
  fireEvent.click(screen.getByText('Kiểm tra kết nối'))
  expect(await screen.findByText(/HTTP 404/)).toBeTruthy()
  fireEvent.click(screen.getByText('Điền gemini-3.5-flash-lite'))
  expect(onSave).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Lưu Gemini'))
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith({
      geminiModel: 'gemini-3.5-flash-lite',
    }),
  )
})
it('giữ khóa đã lưu và kiểm tra kết nối', async () => {
  const onSave = vi.fn(),
    onTest = vi.fn().mockResolvedValue({ ok: true, model: 'gemini' })
  render(
    <GeminiSettings
      settings={{ hasGeminiApiKey: true, geminiModel: 'gemini' }}
      onSave={onSave}
      onTest={onTest}
    />,
  )
  expect(screen.getByPlaceholderText('Đã lưu').getAttribute('type')).toBe(
    'password',
  )
  fireEvent.click(screen.getByText('Kiểm tra kết nối'))
  await waitFor(() => expect(onTest).toHaveBeenCalled())
  fireEvent.click(await screen.findByText('Lưu Gemini'))
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith({ geminiModel: 'gemini' }),
  )
})
