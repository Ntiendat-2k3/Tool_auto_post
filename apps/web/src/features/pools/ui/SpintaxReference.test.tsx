import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SpintaxReference } from './SpintaxReference'

afterEach(cleanup)

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

describe('SpintaxReference', () => {
  it('hiển thị bảng tra cứu các token spintax và bộ emoji [r0..r8]', () => {
    render(<SpintaxReference />)

    for (const token of [
      '{a|b|c}',
      '{caption}',
      '{link}',
      '[r]',
      '[r0]',
      '[r8]',
      '[n]',
      '[w]',
      '[d]',
      '[t]',
      '\\[r]',
    ]) {
      expect(screen.getByText(token)).toBeTruthy()
    }
  })

  it('bấm Thử 5 biến thể gọi onPreview và hiển thị kết quả', async () => {
    const onPreview = vi
      .fn()
      .mockResolvedValue([
        'Kết quả 1',
        'Kết quả 2',
        'Kết quả 3',
        'Kết quả 4',
        'Kết quả 5',
      ])
    render(<SpintaxReference onPreview={onPreview} />)

    fireEvent.change(screen.getByLabelText('Mẫu thử Spintax'), {
      target: { value: '{Chào|Hi} {caption} {link} [r0]' },
    })
    fireEvent.change(screen.getByLabelText('Caption mẫu (tuỳ chọn)'), {
      target: { value: 'Phim hay #tag' },
    })
    fireEvent.change(screen.getByLabelText('Link mẫu (tuỳ chọn)'), {
      target: { value: 'https://example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Thử 5 biến thể' }))

    await waitFor(() =>
      expect(onPreview).toHaveBeenCalledWith({
        text: '{Chào|Hi} {caption} {link} [r0]',
        count: 5,
        caption: 'Phim hay #tag',
        link: 'https://example.com',
      }),
    )
    expect(await screen.findByText('Kết quả 1')).toBeTruthy()
    expect(screen.getByText('Kết quả 5')).toBeTruthy()
  })
})
