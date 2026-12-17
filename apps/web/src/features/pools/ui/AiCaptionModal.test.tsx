import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AiCaptionModal } from './AiCaptionModal'

const mocks = vi.hoisted(() => ({ status: vi.fn(), generate: vi.fn() }))
vi.mock('../../settings/settings.api', () => ({
  useCaptionAiStatus: mocks.status,
}))
vi.mock('../pools.api', () => ({ generateCaptions: mocks.generate }))
afterEach(cleanup)
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)
const props = {
  poolId: 'pool',
  onAdd: vi.fn(),
  onClose: vi.fn(),
  onImport: vi.fn(),
}
it('hướng dẫn khi thiếu khóa', () => {
  mocks.status.mockReturnValue({ data: { ready: false } })
  render(<AiCaptionModal {...props} kind="bio" strategy="random" />)
  expect(screen.getByText('Cài đặt')).toBeTruthy()
})
async function generate(bio: boolean) {
  mocks.status.mockReturnValue({ data: { ready: true } })
  mocks.generate.mockResolvedValue({
    nextSeq: 5,
    candidates: [{ text: 'a\nb' }, { text: 'dup', duplicateRisk: true }],
  })
  render(
    <AiCaptionModal
      {...props}
      kind={bio ? 'bio' : 'caption'}
      strategy={bio ? 'random' : 'sequential'}
    />,
  )
  fireEvent.change(screen.getByLabelText('Yêu cầu'), {
    target: { value: 'hello' },
  })
  fireEvent.click(screen.getByText('Tạo nội dung'))
  return screen.findByLabelText('Nội dung 1', {}, { timeout: 10000 })
}
it('bỏ chọn trùng và giữ xuống dòng khi nhập STT', async () => {
  await generate(false)
  fireEvent.click(screen.getByText('Lưu vào kho'))
  expect(props.onImport).toHaveBeenCalledWith({
    mode: 'append',
    items: [{ seq: 5, text: 'a\nb' }],
  })
})
it('khóa tiểu sử quá dài sau khi sửa', async () => {
  const input = await generate(true)
  fireEvent.change(input, { target: { value: 'x'.repeat(256) } })
  expect(screen.getByLabelText('Chọn mục 1').hasAttribute('disabled')).toBe(
    true,
  )
  expect(screen.getByText('Lưu vào kho').closest('button')?.disabled).toBe(true)
  fireEvent.change(input, { target: { value: 'x'.repeat(255) } })
  fireEvent.click(screen.getByLabelText('Chọn mục 1'))
  fireEvent.click(screen.getByText('Lưu vào kho'))
  expect(props.onAdd).toHaveBeenCalledWith(['x'.repeat(255)])
})
