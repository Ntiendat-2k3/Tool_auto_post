import type { PoolDto, PoolItemDto } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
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

const linkPools: PoolDto[] = [
  {
    id: 'lp1',
    kind: 'link',
    name: 'Kho link phim',
    strategy: 'random',
    linkedLinkPoolId: null,
    itemCount: 3,
  },
]

describe('PoolItemsEditor', () => {
  it('tách mục theo 1 dòng trắng và giữ nguyên xuống dòng đơn trong cùng mục', () => {
    const onAdd = vi.fn()
    render(<PoolItemsEditor items={[]} onAdd={onAdd} onRemove={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Thêm mục'), {
      target: { value: 'Dòng 1a\nDòng 1b\n\n  Mục 2  \n\n{c|d}' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Thêm 3 mục/ }))
    expect(onAdd).toHaveBeenCalledWith(['Dòng 1a\nDòng 1b', 'Mục 2', '{c|d}'])
  })

  it('bấm Thay thế tất cả gọi onReplace với danh sách block đã tách', async () => {
    const onReplace = vi.fn().mockResolvedValue({ added: 2, total: 2 })
    render(
      <PoolItemsEditor
        items={[{ id: '1', text: 'Cũ', seq: null }]}
        onAdd={vi.fn()}
        onReplace={onReplace}
        onRemove={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByLabelText('Thêm mục'), {
      target: { value: 'Mục mới 1\n\nMục mới 2' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Thay thế tất cả/ }))
    await waitFor(() =>
      expect(onReplace).toHaveBeenCalledWith(['Mục mới 1', 'Mục mới 2']),
    )
  })

  it('kho sequential hiện badge STT N và cho chọn file .txt gọi onImport', async () => {
    const onImport = vi
      .fn()
      .mockResolvedValue({ added: 2, updated: 0, total: 2 })
    const items: PoolItemDto[] = [{ id: 'i1', text: 'Caption số 7', seq: 7 }]
    render(
      <PoolItemsEditor
        items={items}
        kind="caption"
        strategy="sequential"
        onAdd={vi.fn()}
        onImport={onImport}
        onRemove={vi.fn()}
      />,
    )
    expect(screen.getByText('STT 7')).toBeTruthy()

    const file = new File(['1. Mục một\n\n2. Mục hai'], 'captions.txt', {
      type: 'text/plain',
    })
    const fileInput = screen.getByLabelText(/Chọn tệp \.txt hoặc \.csv/i)
    fireEvent.change(fileInput, { target: { files: [file] } })

    await waitFor(() => expect(screen.getByText(/Hợp lệ: 2 mục/i)).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: /Import theo STT/i }))
    await waitFor(() =>
      expect(onImport).toHaveBeenCalledWith({
        rawText: '1. Mục một\n\n2. Mục hai',
        format: 'txt',
        mode: 'append',
      }),
    )
  })

  it('kho link cảnh báo khi có dòng không phải URL http(s)', () => {
    render(
      <PoolItemsEditor
        items={[{ id: 'l1', text: 'khong-phai-url', seq: null }]}
        kind="link"
        onAdd={vi.fn()}
        onRemove={vi.fn()}
      />,
    )
    expect(screen.getByText('URL lạ')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Thêm mục'), {
      target: { value: 'abc-not-url' },
    })
    expect(screen.getByText(/URL không hợp lệ/i)).toBeTruthy()
  })

  it('kho caption hiển thị thông tin gắn Link Pool', () => {
    render(
      <PoolItemsEditor
        items={[]}
        kind="caption"
        strategy="random"
        linkedLinkPoolId="lp1"
        linkPools={linkPools}
        onLinkPoolChange={vi.fn()}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
      />,
    )
    expect(screen.getByText('Link Pool đi kèm')).toBeTruthy()
    expect(screen.getByText(/Kho link phim/)).toBeTruthy()
  })
})
