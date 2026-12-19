import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PagesTable } from './PagesTable'

afterEach(cleanup)

it('nút xóa trên thẻ dùng đúng trang kể cả khi đang chọn trang khác', () => {
  const page = {
    id: '1',
    name: 'Trang A',
    pictureUrl: null,
    groupId: null,
    rule: null,
    status: 'active',
    publishMode: 'tool',
  } as const
  const second = { ...page, id: '2', name: 'Trang B' }
  const remove = vi.fn()
  const toggle = vi.fn()
  render(
    <PagesTable
      pages={[page, second]}
      selectedIds={['1']}
      focusId="1"
      onSelect={vi.fn()}
      ruleSummary={{}}
      pendingCounts={{}}
      groupNames={{}}
      onCheck={vi.fn()}
      onToggle={toggle}
      onRemove={remove}
    />,
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Xóa Trang B khỏi ứng dụng' }),
  )
  expect(remove).toHaveBeenCalledWith(second)
  expect(toggle).not.toHaveBeenCalled()
})
