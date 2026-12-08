import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoolItemsEditor } from './PoolItemsEditor'

afterEach(cleanup)

// jsdom không có ResizeObserver mà antd (TextArea) cần.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)

describe('PoolItemsEditor', () => {
  it('dán nhiều dòng: bỏ dòng trống, cắt khoảng trắng, mỗi dòng một mục', () => {
    const onAdd = vi.fn()
    render(<PoolItemsEditor items={[]} onAdd={onAdd} onRemove={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Thêm mục'), {
      target: { value: 'a\n\n b \n{c|d}' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Thêm \d+ mục/ }))
    expect(onAdd).toHaveBeenCalledWith(['a', 'b', '{c|d}'])
  })
})
