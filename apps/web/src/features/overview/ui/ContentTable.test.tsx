import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { ContentTable } from './ContentTable'
import { postFixture, stubMatchMedia } from './test-fixtures'

beforeAll(() => {
  vi.stubGlobal('matchMedia', stubMatchMedia())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})
afterEach(cleanup)

it('bảng có đủ cột như Thư viện nội dung của Facebook', () => {
  render(<ContentTable rows={[postFixture()]} loading={false} days={30} />)
  for (const t of [
    'Lượt xem',
    'Người xem',
    'Lượt tương tác',
    'Lượt theo dõi',
    'Bình luận',
    'Thời gian xem',
    'Thời gian xem trung bình',
    'Lượt xem tối thiểu 3 giây',
    'Lượt xem tối thiểu 1 phút',
  ])
    expect(screen.getAllByText(t, { exact: true }).length).toBeGreaterThan(0)
  expect(screen.getByRole('button', { name: /Cột/ })).toBeTruthy()
})
