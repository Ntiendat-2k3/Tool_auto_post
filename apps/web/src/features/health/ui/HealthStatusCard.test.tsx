import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HealthStatusCard } from './HealthStatusCard'

describe('HealthStatusCard', () => {
  it('hiện trạng thái API và cơ sở dữ liệu', () => {
    render(
      <HealthStatusCard
        query={{
          data: {
            api: 'ok',
            db: 'error',
            checkedAt: '2026-01-01T00:00:00.000Z',
          },
          isError: false,
          isPending: false,
        }}
      />,
    )
    expect(screen.getByText('API: OK')).toBeTruthy()
    expect(screen.getByText('Cơ sở dữ liệu: Lỗi')).toBeTruthy()
  })

  it('hiện thông báo khi query lỗi', () => {
    render(
      <HealthStatusCard
        query={{ data: undefined, isError: true, isPending: false }}
      />,
    )
    expect(screen.getByText('Không kết nối được API')).toBeTruthy()
  })
})
