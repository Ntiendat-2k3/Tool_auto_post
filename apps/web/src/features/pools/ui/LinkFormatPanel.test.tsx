import type { LinkFormatRule } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LinkFormatPanel } from './LinkFormatPanel'

afterEach(cleanup)

describe('LinkFormatPanel', () => {
  it('nhập URL mẫu, bấm Thêm điền dòng vào bảng và lưu quy tắc', async () => {
    const onSave = vi
      .fn()
      .mockImplementation(async (rules: LinkFormatRule[]) => rules)
    render(<LinkFormatPanel rules={[]} onSave={onSave} onTest={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('Link mẫu'), {
      target: { value: 'https://phim.sbs/article/co-gai-nam-ay' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }))

    const domainInput = screen.getByLabelText(
      'Domain dòng 1',
    ) as HTMLInputElement
    const prefixInput = screen.getByLabelText(
      'Đoạn cố định dòng 1',
    ) as HTMLInputElement
    const subSwitch = screen.getByRole('switch', {
      name: 'Cả subdomain dòng 1',
    })

    expect(domainInput.value).toBe('phim.sbs')
    expect(prefixInput.value).toBe('article')
    expect(subSwitch.getAttribute('aria-checked')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Lưu quy tắc' }))
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith([
        { domain: 'phim.sbs', prefix: 'article', includeSubdomains: true },
      ]),
    )
  })

  it('nhập tên tệp thử gọi onTest và hiển thị kết quả restored', async () => {
    const onTest = vi.fn().mockResolvedValue({
      suggested: null,
      restored: 'https://phim.sbs/article/co-gai-nam-ay.mp4',
    })
    const initialRules: LinkFormatRule[] = [
      { domain: 'phim.sbs', prefix: 'article', includeSubdomains: true },
    ]
    render(
      <LinkFormatPanel rules={initialRules} onSave={vi.fn()} onTest={onTest} />,
    )

    fireEvent.change(screen.getByLabelText('Tên tệp thử'), {
      target: { value: 'httpsphim.sbsarticleco-gai-nam-ay.mp4' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Thử ngay' }))

    await waitFor(() =>
      expect(onTest).toHaveBeenCalledWith(
        'httpsphim.sbsarticleco-gai-nam-ay.mp4',
        initialRules,
      ),
    )
    expect(
      await screen.findByText('https://phim.sbs/article/co-gai-nam-ay.mp4'),
    ).toBeTruthy()
  })

  it('bấm Thử ngay lọc bỏ dòng trống domain và trim khoảng trắng trước khi gọi onTest', async () => {
    const onTest = vi.fn().mockResolvedValue({
      suggested: null,
      restored: 'https://phim.sbs/article/co-gai-nam-ay.mp4',
    })
    render(
      <LinkFormatPanel
        rules={[
          {
            domain: '  phim.sbs  ',
            prefix: '  article  ',
            includeSubdomains: true,
          },
        ]}
        onSave={vi.fn()}
        onTest={onTest}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '+ Thêm dòng trống' }))
    fireEvent.change(screen.getByLabelText('Tên tệp thử'), {
      target: { value: 'httpsphim.sbsarticleco-gai-nam-ay.mp4' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Thử ngay' }))

    await waitFor(() =>
      expect(onTest).toHaveBeenCalledWith(
        'httpsphim.sbsarticleco-gai-nam-ay.mp4',
        [{ domain: 'phim.sbs', prefix: 'article', includeSubdomains: true }],
      ),
    )
  })
})
