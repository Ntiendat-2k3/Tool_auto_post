import type { PoolDto, PoolItemDto } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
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

  it('reset input.value sau khi đọc tệp để có thể chọn lại cùng tệp và khoá Import khi CSV chỉ có header', async () => {
    const onImport = vi
      .fn()
      .mockResolvedValue({ added: 0, updated: 0, total: 0 })
    render(
      <PoolItemsEditor
        items={[{ id: 'i1', text: 'Caption cũ', seq: 1 }]}
        kind="caption"
        strategy="sequential"
        onAdd={vi.fn()}
        onImport={onImport}
        onRemove={vi.fn()}
      />,
    )

    const fileInput = screen.getByLabelText(
      /Chọn tệp \.txt hoặc \.csv/i,
    ) as HTMLInputElement
    let assignedValue = 'C:\\fakepath\\header-only.csv'
    Object.defineProperty(fileInput, 'value', {
      configurable: true,
      get: () => assignedValue,
      set: (v: string) => {
        assignedValue = v
      },
    })

    const headerOnlyCsv = new File(['STT,NoiDung'], 'header-only.csv', {
      type: 'text/csv',
    })
    fireEvent.change(fileInput, { target: { files: [headerOnlyCsv] } })

    await waitFor(() => expect(fileInput.value).toBe(''))
    expect(screen.getByText(/Chưa có dòng dữ liệu hợp lệ nào/i)).toBeTruthy()

    const importBtn = screen.getByRole('button', {
      name: /Import theo STT/i,
    }) as HTMLButtonElement
    expect(importBtn.disabled).toBe(true)
    fireEvent.click(importBtn)
    expect(onImport).not.toHaveBeenCalled()
  })

  it('không phát sinh unhandled rejection khi onClear hoặc onLinkPoolChange reject', async () => {
    const onClear = vi.fn().mockRejectedValue(new Error('Clear failed'))
    const onLinkPoolChange = vi.fn().mockRejectedValue(new Error('Link failed'))
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)

    try {
      render(
        <PoolItemsEditor
          items={[{ id: 'i1', text: 'Mục 1', seq: null }]}
          kind="caption"
          strategy="random"
          poolId="c1"
          linkedLinkPoolId={null}
          linkPools={linkPools}
          onLinkPoolChange={onLinkPoolChange}
          onAdd={vi.fn()}
          onClear={onClear}
          onRemove={vi.fn()}
        />,
      )

      fireEvent.click(screen.getByRole('button', { name: 'Xoá sạch' }))
      const tooltip = await screen.findByRole('tooltip')
      fireEvent.click(within(tooltip).getByRole('button', { name: 'Xoá sạch' }))
      await waitFor(() => expect(onClear).toHaveBeenCalled())

      fireEvent.mouseDown(
        screen.getByRole('combobox', { name: 'Link Pool đi kèm' }),
      )
      fireEvent.click(await screen.findByText(/Kho link phim/))
      await waitFor(() =>
        expect(onLinkPoolChange).toHaveBeenCalledWith('c1', 'lp1'),
      )

      await new Promise((r) => setTimeout(r, 20))
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('kho comment_image hiển thị thumbnail, STT N, upload nhiều ảnh và reset input.value', async () => {
    const uploadImage = vi
      .fn()
      .mockResolvedValueOnce({ id: '00000000-0000-4000-8000-000000000002' })
      .mockResolvedValueOnce({ id: '00000000-0000-4000-8000-000000000003' })
    const onAddImageItems = vi.fn().mockResolvedValue({ added: 2 })
    const items: PoolItemDto[] = [
      {
        id: 'im1',
        text: '01_anh-dep.png',
        seq: 1,
        mediaId: '00000000-0000-4000-8000-000000000001',
        mediaUrl: '/api/media/00000000-0000-4000-8000-000000000001/file',
      },
    ]

    render(
      <PoolItemsEditor
        items={items}
        kind="comment_image"
        strategy="sequential"
        poolId="img-pool-1"
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        uploadImage={uploadImage}
        onAddImageItems={onAddImageItems}
      />,
    )

    const img = screen.getByRole('img', {
      name: '01_anh-dep.png',
    }) as HTMLImageElement
    expect(img.getAttribute('src')).toBe(
      '/api/media/00000000-0000-4000-8000-000000000001/file',
    )
    expect(screen.getByText('STT 1')).toBeTruthy()
    expect(screen.queryByLabelText('Link Pool đi kèm')).toBeNull()
    expect(screen.queryByLabelText('Thêm mục')).toBeNull()

    const fileInput = screen.getByLabelText(
      /Chọn ảnh tải lên/i,
    ) as HTMLInputElement
    let assignedValue = 'C:\\fakepath\\02_hai.jpg'
    Object.defineProperty(fileInput, 'value', {
      configurable: true,
      get: () => assignedValue,
      set: (v: string) => {
        assignedValue = v
      },
    })

    const f2 = new File(['a'], '02_hai.jpg', { type: 'image/jpeg' })
    const f3 = new File(['b'], '03_ba.png', { type: 'image/png' })
    fireEvent.change(fileInput, { target: { files: [f2, f3] } })

    await waitFor(() =>
      expect(onAddImageItems).toHaveBeenCalledWith([
        {
          mediaId: '00000000-0000-4000-8000-000000000002',
          filename: '02_hai.jpg',
          seq: 2,
        },
        {
          mediaId: '00000000-0000-4000-8000-000000000003',
          filename: '03_ba.png',
          seq: 3,
        },
      ]),
    )
    expect(uploadImage).toHaveBeenCalledTimes(2)
    expect(fileInput.value).toBe('')
  })

  it('kho comment_image sequential chặn upload khi tệp thiếu STT hoặc trùng STT và hỗ trợ xoá an toàn', async () => {
    const uploadImage = vi.fn()
    const onAddImageItems = vi.fn()
    const onClear = vi.fn().mockRejectedValue(new Error('Clear failed'))
    const onRemove = vi.fn().mockRejectedValue(new Error('Remove failed'))
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => unhandled.push(reason)
    process.on('unhandledRejection', onUnhandled)

    try {
      render(
        <PoolItemsEditor
          items={[
            {
              id: 'im1',
              text: '01_co-san.png',
              seq: 1,
              mediaId: '00000000-0000-4000-8000-000000000001',
              mediaUrl: '/api/media/00000000-0000-4000-8000-000000000001/file',
            },
          ]}
          kind="comment_image"
          strategy="sequential"
          poolId="img-pool-1"
          onAdd={vi.fn()}
          onRemove={onRemove}
          onClear={onClear}
          uploadImage={uploadImage}
          onAddImageItems={onAddImageItems}
        />,
      )

      const fileInput = screen.getByLabelText(
        /Chọn ảnh tải lên/i,
      ) as HTMLInputElement
      const badFile = new File(['x'], 'anh-khong-stt.png', {
        type: 'image/png',
      })
      fireEvent.change(fileInput, { target: { files: [badFile] } })

      expect(
        await screen.findByText(/Tệp thiếu STT: anh-khong-stt\.png/i),
      ).toBeTruthy()
      expect(uploadImage).not.toHaveBeenCalled()
      expect(onAddImageItems).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Xoá' }))
      await waitFor(() => expect(onRemove).toHaveBeenCalledWith('im1'))

      fireEvent.click(screen.getByRole('button', { name: 'Xoá sạch' }))
      const tooltip = await screen.findByRole('tooltip')
      fireEvent.click(within(tooltip).getByRole('button', { name: 'Xoá sạch' }))
      await waitFor(() => expect(onClear).toHaveBeenCalled())

      await new Promise((r) => setTimeout(r, 20))
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('kho comment_image sequential chặn upload khi các tệp chọn trùng STT', async () => {
    const uploadImage = vi.fn()
    const onAddImageItems = vi.fn()

    render(
      <PoolItemsEditor
        items={[]}
        kind="comment_image"
        strategy="sequential"
        poolId="img-pool-1"
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        uploadImage={uploadImage}
        onAddImageItems={onAddImageItems}
      />,
    )

    const fileInput = screen.getByLabelText(
      /Chọn ảnh tải lên/i,
    ) as HTMLInputElement
    const f1 = new File(['a'], '1_a.jpg', { type: 'image/jpeg' })
    const f2 = new File(['b'], '1_b.jpg', { type: 'image/jpeg' })
    fireEvent.change(fileInput, { target: { files: [f1, f2] } })

    expect(await screen.findByText(/Trùng STT.*1/i)).toBeTruthy()
    expect(uploadImage).not.toHaveBeenCalled()
    expect(onAddImageItems).not.toHaveBeenCalled()
  })

  it('kho comment_image vẫn lưu các ảnh upload thành công và nêu tên tệp lỗi khi upload thất bại một phần', async () => {
    const uploadImage = vi
      .fn()
      .mockResolvedValueOnce({ id: '00000000-0000-4000-8000-000000000011' })
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockResolvedValueOnce({ id: '00000000-0000-4000-8000-000000000013' })
    const onAddImageItems = vi.fn().mockResolvedValue({ added: 2 })

    render(
      <PoolItemsEditor
        items={[]}
        kind="comment_image"
        strategy="random"
        poolId="img-pool-1"
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        uploadImage={uploadImage}
        onAddImageItems={onAddImageItems}
      />,
    )

    const fileInput = screen.getByLabelText(
      /Chọn ảnh tải lên/i,
    ) as HTMLInputElement
    const f1 = new File(['a'], '01_mot.jpg', { type: 'image/jpeg' })
    const f2 = new File(['b'], '02_hai.jpg', { type: 'image/jpeg' })
    const f3 = new File(['c'], '03_ba.jpg', { type: 'image/jpeg' })
    fireEvent.change(fileInput, { target: { files: [f1, f2, f3] } })

    await waitFor(() =>
      expect(onAddImageItems).toHaveBeenCalledWith([
        {
          mediaId: '00000000-0000-4000-8000-000000000011',
          filename: '01_mot.jpg',
        },
        {
          mediaId: '00000000-0000-4000-8000-000000000013',
          filename: '03_ba.jpg',
        },
      ]),
    )
    expect(uploadImage).toHaveBeenCalledTimes(3)
    expect(
      await screen.findByText(
        /Đã tải 2\/3 ảnh; lỗi 1 tệp: 02_hai\.jpg \(Network timeout\)/i,
      ),
    ).toBeTruthy()
  })
})
it('khóa thêm và thay thế khi một tiểu sử quá dài', () => {
  render(
    <PoolItemsEditor
      items={[]}
      kind="bio"
      onAdd={vi.fn()}
      onReplace={vi.fn()}
      onRemove={vi.fn()}
    />,
  )
  fireEvent.change(screen.getByLabelText('Thêm mục'), {
    target: { value: `abc\n\n${'x'.repeat(256)}` },
  })
  expect(screen.getByText('256/255')).toBeTruthy()
  for (const name of ['Thêm 2 mục', 'Thay thế tất cả'])
    expect(screen.getByText(name).hasAttribute('disabled')).toBe(true)
})
