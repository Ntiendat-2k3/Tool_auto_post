import type { AlertDto } from '@tap/shared'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AlertList } from './AlertList'

afterEach(cleanup)

function alert(id: string, severity: AlertDto['severity']): AlertDto {
  return {
    id,
    code: `code_${id}`,
    severity,
    message: `Cảnh báo ${id}`,
    fixHint: `Cách sửa ${id}`,
    fixPath: '/fanpage',
    firstSeen: '2026-12-08T01:00:00.000Z',
    lastSeen: '2026-12-08T02:00:00.000Z',
    count: 1,
    dismissed: false,
  }
}

describe('AlertList', () => {
  it('đếm theo mức độ và bấm Ẩn thì gọi dismiss(id)', () => {
    const onDismiss = vi.fn()
    render(
      <AlertList
        open={[
          alert('a1', 'blocking'),
          alert('a2', 'minor'),
          alert('a3', 'minor'),
        ]}
        onDismiss={onDismiss}
        onGoFix={() => {}}
      />,
    )
    const count = (name: string) =>
      within(screen.getByRole('region', { name })).getByTestId('count')
        .textContent
    expect(count('Chặn đứng')).toBe('1')
    expect(count('Nặng')).toBe('0')
    expect(count('Nhắc nhở')).toBe('2')

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Ẩn' })[0] as HTMLElement,
    )
    expect(onDismiss).toHaveBeenCalledWith('a1')
  })
})
