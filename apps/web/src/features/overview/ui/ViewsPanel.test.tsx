import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { pageFixture, stubMatchMedia } from './test-fixtures'
import { ViewsPanel } from './ViewsPanel'

beforeAll(() => {
  vi.stubGlobal('matchMedia', stubMatchMedia())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
})
afterEach(cleanup)

const days = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']

it('4 thẻ có % so với kỳ trước; bấm thẻ thì biểu đồ vẽ chỉ số đó', () => {
  render(
    <ViewsPanel
      pg={pageFixture()}
      days={days}
      period={30}
      onPeriod={() => {}}
    />,
  )
  expect(screen.getByRole('button', { name: /^29.*Lượt xem/ })).toBeTruthy()
  expect(screen.getByText('↑ 61%')).toBeTruthy()
  expect(screen.getByText('↓ 20%')).toBeTruthy()
  expect(screen.getByText('1 phút 13 giây')).toBeTruthy()
  // Kỳ trước 0, kỳ này 0 ⇒ không chia cho 0.
  expect(screen.getByText('– 0%')).toBeTruthy()

  const time = screen.getByRole('button', { name: /Thời gian xem/ })
  fireEvent.click(time)
  expect(time.getAttribute('aria-pressed')).toBe('true')
  expect(
    screen.getByRole('img', { name: /Thời gian xem theo ngày/ }),
  ).toBeTruthy()
})
