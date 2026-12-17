import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { GeminiSettings } from './GeminiSettings'

afterEach(cleanup)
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
